import { UNKNOWN } from './company.js';

// Enum labels for the follow-up (action) fields. A value the screen does not know reads "Unknown".
export const ACTION_TYPE = {
  EMAIL: 'Email', CALL: 'Call', SEND_SAMPLE: 'Send sample', SEND_CATALOGUE: 'Send catalogue', SEND_QUOTATION: 'Send quotation',
  MEETING: 'Meeting', FOLLOW_UP: 'Follow-up', RESEARCH_GAP: 'Research gap', OTHER: 'Other',
};
export const ACTION_CHANNEL = { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' };
export const ACTION_STATUS = { DRAFT: 'Draft', OPEN: 'Open', IN_PROGRESS: 'In progress', DONE: 'Done', CANCELLED: 'Cancelled' };
export const ACTION_PRIORITY = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' };
export const ACTION_OUTCOME = {
  NO_RESPONSE: 'No response', INTERESTED: 'Interested', REQUESTED_PRICING: 'Requested pricing', REQUESTED_SAMPLE: 'Requested sample',
  REQUIREMENT_RECEIVED: 'Requirement received', MEETING_BOOKED: 'Meeting booked', NOT_INTERESTED: 'Not interested', OTHER: 'Other', NOT_APPLICABLE: 'Not applicable',
};
export const DUE_FILTER = { overdue: 'Overdue', today: 'Due today', this_week: 'Due this week' };

// pill colours (existing pill styles); a status the screen does not know is grey
export const STATUS_PILL = { DRAFT: 'pill-grey', OPEN: 'pill-blue', IN_PROGRESS: 'pill-yellow', DONE: 'pill-green', CANCELLED: 'pill-grey' };
export const PRIORITY_PILL = { HIGH: 'pill-red', MEDIUM: 'pill-yellow', LOW: 'pill-grey' };

// Who finished or cancelled a follow-up (closedById/closedByName). The server leaves both empty for follow-ups closed before it
// recorded this, so a closed one with no name reads "Unknown" (never the creator or the assignee). null = not closed.
export const closedByLabel = (action) => {
  if (action.status !== 'DONE' && action.status !== 'CANCELLED') return null;
  return action.closedByName || (Number.isInteger(action.closedById) ? `User #${action.closedById}` : UNKNOWN);
};
export const closedVerb = (status) => (status === 'DONE' ? 'Finished' : status === 'CANCELLED' ? 'Cancelled' : '');

export const pick = (map, value) => (value && Object.hasOwn(map, value) ? map[value] : UNKNOWN);
export const pillOf = (map, value) => (value && Object.hasOwn(map, value) ? map[value] : 'pill-grey');

// date and time in the viewer's time zone; a missing or unparseable value reads "No due date" at the call site
export function dateTimeLabel(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export const assigneeLabel = (action) => action.assignedToName || (action.assignedToId ? `User #${action.assignedToId}` : 'Unassigned');

export const ACTION_SENTIMENT = { POSITIVE: 'Positive', NEUTRAL: 'Neutral', NEGATIVE: 'Negative' };

// "MANUAL" -> "Manual"; the set of origins is not documented, so any text is humanised.
export function humanizeOrigin(value) {
  if (!value) return UNKNOWN;
  const text = String(value).replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// 2500.5 + "EUR" -> "€2,500.50" (viewer's locale); an unknown or invalid currency falls back to "2500.50 CODE". Null value reads "Unknown".
export function moneyLabel(value, currency) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return UNKNOWN;
  const code = /^[A-Za-z]{3}$/.test(currency || '') ? currency.toUpperCase() : null;
  if (!code) return value.toFixed(2);
  try { return new Intl.NumberFormat([], { style: 'currency', currency: code }).format(value); } catch { return `${value.toFixed(2)} ${code}`; }
}
