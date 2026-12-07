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

export const NEXT_ACTIONS = {
  EMAIL: 'Send an email', CALL: 'Make a call', SEND_SAMPLE: 'Send a sample', SEND_CATALOGUE: 'Send the catalogue',
  MEETING: 'Arrange a meeting', RESEARCH_GAP: 'Fill a research gap', FOLLOW_UP: 'Follow up',
};
export const SCORE_TYPE = { MANUAL: 'Entered by a person', SYSTEM: 'Calculated by the server' };

// What the queue shows for a row's score: the number, or why there is none.
export const queueScoreText = (row) => (Number.isFinite(row.currentScore) ? String(row.currentScore) : row.currentScoreId ? 'Not enough data' : 'Not scored');

const formulaSafe = (text) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const cell = (value) => `"${formulaSafe(String(value ?? '')).replaceAll('"', '""')}"`;

// The queue as CSV text. A cell that starts like a spreadsheet formula gets a leading quote mark, so opening the file never runs one.
export function queueCsv(rows) {
  const head = ['Company', 'Website', 'Country', 'Owner', 'Category', 'Status', 'Score', 'Priority', 'Score type', 'Scored by', 'Scored on', 'System score', 'Recommended product', 'Next action', 'Pitch angle'];
  const lines = rows.map((row) => [
    row.displayName, row.primaryDomain, row.countryCode, row.ownerName, row.productCategory, row.state === 'SCORED' ? 'Scored' : 'Pending',
    Number.isFinite(row.currentScore) ? row.currentScore : '', row.priorityTier || '', row.currentScoreType ? SCORE_TYPE[row.currentScoreType] || row.currentScoreType : '',
    row.scoredByName, row.scoredAt ? row.scoredAt.slice(0, 10) : '', Number.isFinite(row.systemScore) ? row.systemScore : '',
    row.recommendedProduct, NEXT_ACTIONS[row.recommendedNextAction] || row.recommendedNextAction, row.pitchAngle,
  ].map(cell).join(','));
  return [head.map(cell).join(','), ...lines].join('\r\n');
}

// One line under each dimension's name on the entry form.
export const DIMENSION_HELP = {
  COMPANY_FIT: 'The company matches Tanshu’s target customers.',
  PRODUCT_FIT: 'The best-fit Tanshu product or category and the need it meets.',
  MARKET_FIT: 'Geography, market demand and target segment.',
  SOURCING_FIT: 'Sourcing need, geography and supplier model.',
  PRICE_FIT: 'Price band and positioning compatibility.',
  CHANNEL_FIT: 'Retail, ecommerce, wholesale or private label.',
  SUSTAINABILITY_FIT: 'Requirements and verifiable sustainability alignment.',
  GROWTH_TRIGGER: 'Launches, hiring, expansion, buying cycles and fairs.',
  DECISION_MAKER_ACCESS: 'Access to the relevant buyer or category contact.',
  EXISTING_RELATIONSHIP_STRENGTH: 'Prior conversations and engagement quality.',
  DATA_EVIDENCE_CONFIDENCE: 'Source reliability, freshness and corroboration.',
};
