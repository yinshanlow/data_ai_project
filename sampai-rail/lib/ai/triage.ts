/**
 * AI-2, free-text report triage (§9 AI-2).
 *
 * Extracts: apparent cause (Cilisos taxonomy), severity, estimated wait, and
 * language, from free text in Bahasa Malaysia, English, or Manglish.
 *
 * Provider design: `TriageProvider` is a swappable interface. If
 * ANTHROPIC_API_KEY is set, an LLM provider is used; otherwise the app runs on
 * `OfflineTriage`, a deterministic keyword matcher. The offline fallback is a
 * feature, not a stopgap, the app must run with no API key (§2.3), and the
 * deterministic path is also the honest baseline the LLM has to beat.
 *
 * Guardrails (§9): a cause is only ever assigned if its evidence is literally
 * present in the text, unclear input maps to 'unspecified'. PII (phone
 * numbers, emails) is stripped before text reaches any model.
 */

export type Cause = 'train-component' | 'track' | 'signalling' | 'psd' | 'power' | 'unspecified';

export interface TriageResult {
  cause: Cause;
  severity: 'low' | 'medium' | 'high' | null;
  estWaitMin: number | null;
  language: 'en' | 'ms' | 'mixed';
  crowding: boolean;
  provider: 'offline-deterministic' | 'anthropic';
  /** the exact token(s) that justified the cause, audit trail against invention */
  evidence: string[];
}

export interface TriageProvider {
  name: string;
  triage(text: string): Promise<TriageResult>;
}

/** Strip PII before any processing (§9 guardrail). */
export function stripPii(text: string): string {
  return text
    .replace(/\+?6?01[0-9][- ]?[0-9]{3,4}[- ]?[0-9]{4}/g, '[phone]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');
}

// --- Cause taxonomy keyword map (Cilisos categories). A cause fires only on
// literal keyword evidence; nothing is inferred beyond it.
const CAUSE_KEYWORDS: Record<Exclude<Cause, 'unspecified'>, string[]> = {
  'train-component': ['rosak', 'breakdown', 'broke down', 'train fault', 'tren rosak', 'door stuck', 'pintu rosak', 'aircond', 'air-cond', 'manual driving', 'manually driven', 'engine'],
  track: ['track', 'landasan', 'rail crack', 'trek'],
  signalling: ['signal', 'isyarat', 'signalling', 'semboyan'],
  psd: ['platform screen door', 'psd', 'pintu platform', 'screen door'],
  power: ['power', 'elektrik', 'electricity', 'bekalan kuasa', 'blackout', 'no power'],
};

const MS_HINTS = ['tak', 'tren', 'kat', 'dah', 'lagi', 'sini', 'orang', 'gerak', 'rosak', 'pukul', 'kena', 'tunggu', 'cakap', 'gila', 'jugak', 'minit', 'takde', 'masih', 'memang', 'teruk', 'semua', 'penuh', 'stesen', 'kata', 'walao', 'lah', 'ni', 'je', 'pun'];
const EN_HINTS = ['the', 'train', 'stuck', 'delay', 'waiting', 'still', 'platform', 'announcement', 'minutes', 'full', 'move', 'crowd', 'issue'];

function detectLanguage(text: string): 'en' | 'ms' | 'mixed' {
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const ms = words.filter((w) => MS_HINTS.includes(w)).length;
  const en = words.filter((w) => EN_HINTS.includes(w)).length;
  if (ms > 0 && en > 0) return 'mixed';
  if (ms > en) return 'ms';
  return 'en';
}

export function triageOffline(raw: string): TriageResult {
  const text = stripPii(raw).toLowerCase();

    let cause: Cause = 'unspecified';
    const evidence: string[] = [];
    for (const [c, kws] of Object.entries(CAUSE_KEYWORDS) as [Exclude<Cause, 'unspecified'>, string[]][]) {
      for (const kw of kws) {
        if (text.includes(kw)) {
          if (cause === 'unspecified') cause = c;
          evidence.push(kw);
        }
      }
    }

    // Estimated wait: an explicit number of minutes in the text, else null.
    const waitMatch = text.match(/(\d{1,3})\s*(min|minit|minutes|minute)/);
    const halfHour = /half an hour|setengah jam/.test(text);
    const estWaitMin = waitMatch ? Math.min(240, parseInt(waitMatch[1], 10)) : halfHour ? 30 : null;

    // Severity from explicit signals only.
    const highSignals = ['tak gerak', 'not moving', 'havent move', "haven't move", 'stop already', 'stuck', 'stopped', 'turun', 'evacuat', 'rosak', 'breakdown', 'semua orang', 'takde train', 'no train'];
    const lowSignals = ['slow', 'perlahan', 'moving', 'gerak sikit', 'delay sikit'];
    let severity: TriageResult['severity'] = null;
    if (highSignals.some((s) => text.includes(s)) || (estWaitMin !== null && estWaitMin >= 20)) severity = 'high';
    else if (lowSignals.some((s) => text.includes(s))) severity = 'low';
    else if (estWaitMin !== null) severity = 'medium';

    const crowding = ['full', 'penuh', 'sardine', 'crowd', 'sesak', 'cannot board', 'tak boleh naik'].some((s) => text.includes(s));

  return { cause, severity, estWaitMin, language: detectLanguage(raw), crowding, provider: 'offline-deterministic', evidence };
}

export class OfflineTriage implements TriageProvider {
  name = 'offline-deterministic';
  async triage(raw: string): Promise<TriageResult> {
    return triageOffline(raw);
  }
}

/**
 * Anthropic provider, used only when ANTHROPIC_API_KEY is set. Same guardrails:
 * the model is instructed to only use causes literally evidenced in the text,
 * and its output is validated against the taxonomy; anything else degrades to
 * the offline result.
 */
export class AnthropicTriage implements TriageProvider {
  name = 'anthropic';
  private fallback = new OfflineTriage();

  async triage(raw: string): Promise<TriageResult> {
    const text = stripPii(raw);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY!,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 300,
          messages: [
            {
              role: 'user',
              content: `You triage commuter reports about Kuala Lumpur rail delays. Text may be English, Bahasa Malaysia, or code-switched Manglish. Reply ONLY with JSON: {"cause": one of ["train-component","track","signalling","psd","power","unspecified"], "severity": "low"|"medium"|"high"|null, "estWaitMin": number|null, "language": "en"|"ms"|"mixed", "crowding": boolean, "evidence": [exact substrings from the text that justify the cause]}. RULES: assign a cause ONLY if the text literally mentions it, do not guess; when unclear use "unspecified" and empty evidence. Text: ${JSON.stringify(text)}`,
            },
          ],
        }),
      });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = await res.json();
      const parsed = JSON.parse(data.content[0].text);
      const okCauses: Cause[] = ['train-component', 'track', 'signalling', 'psd', 'power', 'unspecified'];
      if (!okCauses.includes(parsed.cause)) throw new Error('invalid cause');
      // Guardrail: evidence must actually appear in the text, else downgrade.
      if (parsed.cause !== 'unspecified') {
        const ev: string[] = Array.isArray(parsed.evidence) ? parsed.evidence : [];
        if (!ev.some((e) => text.toLowerCase().includes(String(e).toLowerCase()))) parsed.cause = 'unspecified';
      }
      return { ...parsed, provider: 'anthropic' };
    } catch {
      return this.fallback.triage(raw); // degrade deterministically, never crash a report
    }
  }
}

export function getTriageProvider(): TriageProvider {
  return process.env.ANTHROPIC_API_KEY ? new AnthropicTriage() : new OfflineTriage();
}

/**
 * One-line plain-language incident summaries in EN and BM (§9 AI-2).
 * Deterministic templates over cluster facts, no free generation, so nothing
 * can be invented. (An LLM provider could rewrite these; the facts are fixed.)
 */
const CAUSE_EN: Record<Cause, string> = {
  'train-component': 'a train fault',
  track: 'a track problem',
  signalling: 'a signalling problem',
  psd: 'platform screen door trouble',
  power: 'a power problem',
  unspecified: 'an unconfirmed technical issue',
};
const CAUSE_MS: Record<Cause, string> = {
  'train-component': 'kerosakan tren',
  track: 'masalah landasan',
  signalling: 'masalah isyarat',
  psd: 'masalah pintu platform',
  power: 'masalah bekalan kuasa',
  unspecified: 'masalah teknikal yang belum disahkan',
};

export function incidentSummaries(args: {
  lineName: string;
  from: string | null;
  to: string | null;
  cause: Cause;
  reports: number;
  maxWaitBand: string | null;
}): { en: string; ms: string } {
  const seg = args.from && args.to && args.from !== args.to ? `${args.from}-${args.to}` : (args.from ?? '');
  const wait = args.maxWaitBand ? `; riders report waits of ${args.maxWaitBand} min` : '';
  const waitMs = args.maxWaitBand ? `; penumpang lapor menunggu ${args.maxWaitBand} minit` : '';
  return {
    en: `${args.lineName}: commuters report delays${seg ? ` around ${seg}` : ''}, consistent with ${CAUSE_EN[args.cause]} (${args.reports} reports${wait}).`,
    ms: `${args.lineName}: komuter melaporkan kelewatan${seg ? ` sekitar ${seg}` : ''}, selaras dengan ${CAUSE_MS[args.cause]} (${args.reports} laporan${waitMs}).`,
  };
}
