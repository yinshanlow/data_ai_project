/**
 * Provenance labelling, rule §0.2 of the build spec.
 *
 * Every value displayed anywhere in the UI must carry exactly one of these
 * four badges. There are no unlabelled numbers in this app.
 */
export type Provenance = 'OFFICIAL' | 'COMMUNITY' | 'DERIVED' | 'SEEDED';

export const PROVENANCE_META: Record<
  Provenance,
  { labelKey: string; descriptionKey: string }
> = {
  OFFICIAL: {
    labelKey: 'provenance.official',
    descriptionKey: 'provenance.official.desc',
  },
  COMMUNITY: {
    labelKey: 'provenance.community',
    descriptionKey: 'provenance.community.desc',
  },
  DERIVED: {
    labelKey: 'provenance.derived',
    descriptionKey: 'provenance.derived.desc',
  },
  SEEDED: {
    labelKey: 'provenance.seeded',
    descriptionKey: 'provenance.seeded.desc',
  },
};
