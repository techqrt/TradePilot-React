import { moneyLabel } from './action.js';
import { UNKNOWN } from './company.js';

// The seven stages, in order, spelled exactly as the server filters and saves them.
export const STAGES = ['Research', 'Contacted', 'Qualified', 'Quotation', 'Negotiation', 'Won', 'Lost'];

// Board columns: the seven stages, then the two groups outside them.
export const NO_STAGE = 'NONE';
export const UNRECOGNISED = 'UNRECOGNISED';

export const money = (value, currency) => moneyLabel(value, currency);
export const percentLabel = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value}%` : UNKNOWN);
export const orderDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return UNKNOWN;
  return new Date(`${value}T00:00:00`).toLocaleDateString();
};
export const TIER_PILL = { HIGH: 'pill-green', MEDIUM: 'pill-yellow', LOW: 'pill-grey' };
export const TIER_LABEL = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };

// The summary's group for a column: a stage by name, or noStage / unrecognised. undefined when the summary has not loaded or is odd.
export function groupOf(summary, column) {
  if (!summary) return undefined;
  if (column === NO_STAGE) return summary.noStage;
  if (column === UNRECOGNISED) return summary.unrecognised;
  return Array.isArray(summary.stages) ? summary.stages.find((group) => group.stage === column) : undefined;
}
