// Which dictionary fields the company page's score and recommendation sections show. Since 2026-12-10 (backend b851357) the server fills
// nine score fields from the company's CURRENT score (latest manual, else latest system), INFERRED, null when unknown, read only. Six older
// score fields were retired (volume potential, strategic value, buying intent, lead score, ideal customer fit, prospect potential): they are
// not shown, even while a database still lists them.
export const SCORE_TILES = [
  ['opportunity.opportunity_score', 'Opportunity'], ['opportunity.account_fit_score', 'Account fit'],
  ['opportunity.buying_signal_score', 'Buying signal'], ['opportunity.research_confidence', 'Research confidence'],
];
export const SCORE_FIELDS = [
  'opportunity.sales_priority', 'opportunity.product_fit_score', 'opportunity.decision_maker_accessibility_score',
  'opportunity.last_researched_date', 'opportunity.research_status',
];
// Since the dictionary update of 2026-12-09/10 these are SALES fields: a person fills them in (Edit in the profile below).
export const ACTION_FIELDS = [
  'opportunity.next_best_action', 'opportunity.recommended_offer', 'opportunity.recommended_product_selection',
  'opportunity.recommended_outreach_channel', 'opportunity.recommended_sample_strategy', 'opportunity.why_us',
];

export const fieldMap = (profile) => new Map((profile?.modules || []).flatMap((module) => module.fields || []).map((field) => [field.fieldKey, field]));
// the fields the dictionary actually has, in the order asked for
export const pickFields = (profile, keys) => { const all = fieldMap(profile); return keys.map((key) => all.get(key)).filter(Boolean); };
