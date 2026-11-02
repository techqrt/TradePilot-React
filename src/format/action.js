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

export const pick = (map, value) => (value && Object.hasOwn(map, value) ? map[value] : UNKNOWN);
export const pillOf = (map, value) => (value && Object.hasOwn(map, value) ? map[value] : 'pill-grey');

// date and time in the viewer's time zone; a missing or unparseable value reads "No due date" at the call site
export function dateTimeLabel(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export const assigneeLabel = (action) => action.assignedToName || (action.assignedToId ? `User #${action.assignedToId}` : 'Unassigned');
