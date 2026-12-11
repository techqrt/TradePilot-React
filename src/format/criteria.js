export const NAME_MAX = 150;
// Sources a set must keep at least one of (the server refuses a set with neither).
export const READERS = ['LLM_WEB_SEARCH', 'WEBSITE_FETCH'];
export const labelOf = (list, value) => (list || []).find((item) => item.value === value)?.label || (value ?? 'Unknown');
export const SOURCE_STATE_TEXT = { AVAILABLE: 'Available', DISABLED: 'Switched off by an admin', NEEDS_SETUP: 'Needs setup', NO_ADAPTER: 'Not built yet' };

export const emptyCriteria = (options) => ({
  name: '', questions: [], sources: READERS.filter((key) => (options?.sources || []).some((s) => s.sourceKey === key)),
  depth: 'COMPREHENSIVE', evidenceThreshold: 'ANY_SOURCE', recency: 'MONTHS_24',
});
export const formOf = (set) => ({ name: set.name, questions: [...set.questions], sources: [...set.sources], depth: set.depth, evidenceThreshold: set.evidenceThreshold, recency: set.recency });

const sameList = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
// Only what changed (update). Create sends everything.
export function changesOf(values, original) {
  const out = {};
  if (values.name.trim() !== original.name) out.name = values.name.trim();
  if (!sameList(values.questions, original.questions)) out.questions = values.questions;
  if (!sameList(values.sources, original.sources)) out.sources = values.sources;
  if (values.depth !== original.depth) out.depth = values.depth;
  if (values.evidenceThreshold !== original.evidenceThreshold) out.evidence_threshold = values.evidenceThreshold;
  if (values.recency !== original.recency) out.recency = values.recency;
  return out;
}
export const createBody = (values) => ({ name: values.name.trim(), questions: values.questions, sources: values.sources, depth: values.depth, evidence_threshold: values.evidenceThreshold, recency: values.recency });

export function problemsOf(values) {
  const p = {};
  const name = values.name.trim();
  if (!name) p.name = 'Give the set a name.';
  else if ([...name].length > NAME_MAX) p.name = `Use at most ${NAME_MAX} characters.`;
  if (values.questions.length === 0) p.questions = 'Choose at least one question.';
  if (!values.sources.some((key) => READERS.includes(key))) p.sources = 'Keep web search or the website reader ticked, or the run has nothing to read.';
  return p;
}

// What each evidence threshold does when a run ends (applied since 2026-12-10, docs/frontend-changes-threshold.md). Shown only when the
// server marks the choice `enforced`; otherwise the screen says it is saved but not applied. A field's verification status never changes.
export const THRESHOLD_EFFECT = {
  ANY_SOURCE: 'Nothing extra: a run keeps what it finds.',
  PREFER_CORROBORATED: 'When a run ends, it opens a research gap for each field the business wants confirmed by two kinds of source that rests on one kind only.',
  TWO_INDEPENDENT: 'When a run ends, it opens a research gap for every field the run found that rests on one kind of independent source only.',
};
export function thresholdNote(option) {
  if (!option) return '';
  if (option.enforced !== true) return 'Saved with the run, but not applied yet: it does not change what a run keeps.';
  const effect = Object.hasOwn(THRESHOLD_EFFECT, option.value) ? THRESHOLD_EFFECT[option.value] : 'Applied when a run ends.';
  return `${effect} A stopped run applies nothing, and a field's verification status is never changed by it.`;
}
