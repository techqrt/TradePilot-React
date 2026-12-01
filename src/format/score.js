// Display helpers for opportunity scores (scoring/score/get).
import { UNKNOWN } from './company.js';

// The eleven dimensions the server scores, in reading order.
export const DIMENSIONS = [
  ['COMPANY_FIT', 'Company fit'], ['PRODUCT_FIT', 'Product fit'], ['MARKET_FIT', 'Market fit'], ['SOURCING_FIT', 'Sourcing fit'],
  ['PRICE_FIT', 'Price fit'], ['CHANNEL_FIT', 'Channel fit'], ['SUSTAINABILITY_FIT', 'Sustainability fit'], ['GROWTH_TRIGGER', 'Growth trigger'],
  ['DECISION_MAKER_ACCESS', 'Decision-maker access'], ['EXISTING_RELATIONSHIP_STRENGTH', 'Existing relationship strength'],
  ['DATA_EVIDENCE_CONFIDENCE', 'Data and evidence confidence'],
];

export const TIERS = { HIGH: ['High priority', 'pill-green'], MEDIUM: ['Medium priority', 'pill-yellow'], LOW: ['Low priority', 'pill-grey'] };
export const SCORED_BY = { SYSTEM: 'Calculated by the server', MANUAL: 'Entered by a person' };

const isScore = (value) => Number.isInteger(value) && value >= 0 && value <= 100;
// null means the server had too little data: it is said in words, never shown as 0.
export const valueText = (value, missing = 'Not enough data') => (isScore(value) ? `${value} / 100` : value === null ? missing : UNKNOWN);
export const weightText = (weight) => (Number.isFinite(weight) ? `Counts for ${weight}% of the overall score` : 'Not counted in the overall score');

// In the order above; a dimension this app does not know comes last under the server's own name. Nothing is added for a missing one.
export function orderComponents(components) {
  const list = Array.isArray(components) ? components : [];
  const known = DIMENSIONS.map(([key, label]) => {
    const component = list.find((item) => item.dimension === key);
    return component && { ...component, label };
  }).filter(Boolean);
  const names = new Set(DIMENSIONS.map(([key]) => key));
  return [...known, ...list.filter((item) => !names.has(item.dimension)).map((item) => ({ ...item, label: item.dimension || UNKNOWN }))];
}
