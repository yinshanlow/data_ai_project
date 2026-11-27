# Data & AI Portfolio

**A portfolio monorepo by [Yin Shan Low](https://github.com/yinshanlow)** — seven hands-on projects
spanning classical data engineering, machine learning, GenAI/LLM applications, quantitative
finance, and full-stack product prototyping. Every project runs locally, every claim is
tested, and every number is honest about where it came from.

> 🎯 **The theme that connects everything here:** don't just build the demo — show the
> validation, the limitations, and the integration path to something real.

---

## 📦 What's inside

| Project | What it is | Stack |
|---|---|---|
| 🛒 [**sg-data-ai-demo**](sg-data-ai-demo/) | Customer-intelligence PoC for a fictional e-commerce retailer: synthetic data → PySpark ETL → churn-risk ML model → live Streamlit dashboard | Python, PySpark, scikit-learn, Streamlit |
| 🤖 [**genai-power-platform-agent**](genai-power-platform-agent/) | RAG assistant that answers HR/IT policy questions from company documents — with citations, honest "I don't know" fallbacks, an eval harness, and a documented Power Automate / Copilot Studio integration path | Python, Claude API, FAISS, Power Platform |
| 🧭 [**ops-copilot-agent**](ops-copilot-agent/) | Multi-agent orchestrator that routes live questions between the two projects above using real Claude tool-use — one front door, many backends | Python, Claude tool-use API |
| 📈 [**quant-finance-toolkit**](quant-finance-toolkit/) | Six-part quant library: options pricing (closed-form, trees, MC, PDE), stochastic vol & jumps, fixed income, portfolio risk & VaR, AI-augmented research, and a C++ pricing kernel via pybind11 | Python, NumPy, XGBoost, SHAP, C++ |
| 🚆 [**sampai-rail**](sampai-rail/) | Klang Valley public-transport app for commuters: group-based carpooling, multimodal journey planner, live bus tracking, community rail status — every number carries a provenance badge | Next.js, TypeScript, GTFS open data |
| 🏠 [**RuMampu**](https://github.com/yinshanlow/RuMampu) ↗ | **Final-year project (FIT5120, Monash, team of 5).** Housing-affordability app for Malaysians with irregular income: records real monthly income and spending, stress-tests a home purchase, and shows where a price sits against NAPIC sales. I was frontend lead and owned the AI assistant, voice entry, saving-plan game and house-price map epics · [live app](https://rumampu-frontend.vercel.app/) | Expo React Native, TypeScript, Django, PostgreSQL, Groq LLM |
| 🔬 [**model-validation-framework**](https://github.com/yinshanlow/model-validation-framework) ↗ | Standalone repo: a framework for validating quantitative models against pinned, vendored reference implementations | Python |
| 🧪 [**quant-research-lab**](https://github.com/yinshanlow/quant-research-lab) ↗ | Standalone repo: falsification-first strategy research — pre-registration, walk-forward validation, block bootstrap, permutation tests. **Verdict: the ML signal was not promoted**, and that honest negative result is the point · [live dashboard](https://yinshanlow-quant-research-lab.streamlit.app) | Python, XGBoost, Streamlit |

> ↗ = lives in its own repository (cloned locally beside these, excluded via
> [`.gitignore`](.gitignore) so each stays managed by its own remote).

---

## 🗺️ How the projects connect

These aren't seven isolated demos — they deliberately build on each other:

```mermaid
flowchart LR
    subgraph "Enterprise Data & AI track"
        SG[sg-data-ai-demo<br/>analytics + churn ML] --> OPS[ops-copilot-agent<br/>orchestrator]
        GEN[genai-power-platform-agent<br/>policy RAG] --> OPS
    end
    subgraph "Quantitative finance track"
        QFT[quant-finance-toolkit<br/>pricing · risk · AI research] <-->|cross-validated| QRL[quant-research-lab ↗<br/>pre-registered hypothesis test]
        QFT -.->|models validated by| MVF[model-validation-framework ↗]
    end
    SAM[sampai-rail<br/>full-stack product prototype]
    RUM[RuMampu ↗<br/>final-year team product]
```

- **`ops-copilot-agent`** is an orchestrator over the other two enterprise projects — it
  routes a churn question to `sg-data-ai-demo`'s scored data and a leave-policy question
  to `genai-power-platform-agent`'s RAG service, decided live by Claude tool-use.
- **`quant-research-lab`** tests whether an ML signal beats a hand-crafted momentum
  baseline *from* `quant-finance-toolkit` — one repo goes broad, the other goes deep,
  cross-linked on purpose.
- **`RuMampu`** is my final-year team project and the one closest to a shipped product:
  live on Vercel, three languages, acceptance-tested epic by epic. It lives in a fork of the
  team repository so every teammate's commits stay credited.
- **`sampai-rail`** stands alone as a product prototype: real open data (GTFS,
  data.gov.my), real UX decisions, documented in `DECISIONS.md` / `LIMITATIONS.md` /
  `LEGAL.md`.

---

## 🚀 Quick start

Each project is self-contained with its own README, dependencies, and run instructions.
The general pattern:

**Python projects** (`sg-data-ai-demo`, `genai-power-platform-agent`, `ops-copilot-agent`,
`quant-finance-toolkit`):

```bash
cd <project>
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# then follow that project's README — most have a single entry point or dashboard
```

**Node project** (`sampai-rail`):

```bash
cd sampai-rail
npm install     # auto-downloads real GTFS + ridership data from data.gov.my
npm run dev     # no API keys, no Docker, no cloud account needed
```

All synthetic data is generated by scripts inside each project — no real customer,
employee, or client data appears anywhere in this repository.

---

## 🧭 Where to start reading

- **Interested in enterprise AI?** Start with
  [`genai-power-platform-agent/README.md`](genai-power-platform-agent/README.md) — it covers
  RAG design, evaluation, and the path from prototype to a Teams/Copilot rollout.
- **Interested in quant?** Start with
  [`quant-finance-toolkit/README.md`](quant-finance-toolkit/README.md) — six modules that
  each state their assumptions *and demonstrate where they break*.
- **Interested in product thinking?** Start with
  [`sampai-rail/README.md`](sampai-rail/README.md) — especially its provenance-badge
  system (`OFFICIAL` / `COMMUNITY` / `DERIVED` / `SEEDED`) for labeling every number in the UI.
- **Interested in a real team product?** Start with
  [RuMampu](https://github.com/yinshanlow/RuMampu) — the fork's README opens with my role
  and the epics I owned.
- **Interested in research rigor?** Read the
  [quant-research-lab live dashboard](https://yinshanlow-quant-research-lab.streamlit.app) —
  a pre-registered experiment whose honest answer was *no*.

---

## 📜 Earlier standalone projects

Two earlier repos were the seeds of the quant track, kept public as an honest record of
progression:

- [`options-pricing-toolkit`](https://github.com/yinshanlow/options-pricing-toolkit) —
  Black-Scholes + Greeks, Monte Carlo validation, and a real SPY volatility smile.
  Superseded and expanded by `quant-finance-toolkit`'s `pricing/` module.
- [`quant-momentum-backtester`](https://github.com/yinshanlow/quant-momentum-backtester) —
  a from-scratch backtesting engine focused on honest walk-forward, out-of-sample
  evaluation. Its methodology grew into `quant-research-lab`.

---

## 🤝 About

Built by **Yin Shan Low** — Data & AI engineering with a Power Platform delivery
background, exploring the intersection of classical analytics, GenAI, and quantitative
research.

- GitHub: [@yinshanlow](https://github.com/yinshanlow)
