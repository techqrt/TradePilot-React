// Which dictionary fields the company page's score, brief and recommendation sections show. The server holds them all; scores are
// worked out by the server (none has a value yet) and the rest comes from research.
export const SCORE_TILES = [
  ['opportunity.opportunity_score', 'Opportunity'], ['opportunity.account_fit_score', 'Account fit'],
  ['opportunity.buying_intent_score', 'Buying intent'], ['opportunity.research_confidence', 'Research confidence'],
];
export const BRIEF_FIELDS = ['opportunity.sales_thesis', 'opportunity.recommended_sales_angle', 'events.buying_trigger', 'events.evidence_of_buying_trigger'];
export const SCORE_FIELDS = [
  'opportunity.ideal_customer_fit_score', 'opportunity.product_fit_score', 'opportunity.volume_potential_score', 'opportunity.buying_signal_score',
  'opportunity.decision_maker_accessibility_score', 'opportunity.strategic_value_score', 'opportunity.lead_score', 'opportunity.sales_priority', 'opportunity.prospect_potential',
];
export const ACTION_FIELDS = [
  'opportunity.next_best_action', 'opportunity.recommended_offer', 'opportunity.recommended_product_selection',
  'opportunity.recommended_outreach_channel', 'opportunity.recommended_sample_strategy', 'opportunity.why_us',
];

export const fieldMap = (profile) => new Map((profile?.modules || []).flatMap((module) => module.fields || []).map((field) => [field.fieldKey, field]));
// the fields the dictionary actually has, in the order asked for
export const pickFields = (profile, keys) => { const all = fieldMap(profile); return keys.map((key) => all.get(key)).filter(Boolean); };
