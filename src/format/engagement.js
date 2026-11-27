// Display helpers for the engagement summary (notes-actions/engagement/get).
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_SENTIMENT, ACTION_STATUS, dateTimeLabel, moneyLabel, pick } from './action.js';
import { UNKNOWN } from './company.js';

// Screen order. [field in the answer, label, kind of value]
export const ENGAGEMENT_GROUPS = [
  ['Outreach', [
    ['firstOutreachDate', 'First outreach', 'date'], ['lastContactDate', 'Last contact', 'date'],
    ['lastContactChannel', 'Last contact channel', 'channel'], ['outreachAttempts', 'Outreach attempts', 'count'],
  ]],
  ['Responses', [
    ['responseStatus', 'Latest response', 'outcome'], ['responseSentiment', 'Response sentiment', 'sentiment'],
    ['emailStatus', 'Email', 'outcome'], ['linkedinStatus', 'LinkedIn', 'outcome'], ['whatsappStatus', 'WhatsApp', 'outcome'],
  ]],
  ['Meetings and next step', [
    ['meetingStatus', 'Meeting', 'status'], ['meetingDate', 'Meeting date', 'date'],
    ['nextFollowUpDate', 'Next follow-up', 'date'], ['nextAction', 'Next action', 'text'],
  ]],
  ['Samples and quotations', [
    ['sampleRequested', 'Sample requested', 'yesno'], ['sampleSent', 'Sample sent', 'yesno'],
    ['quotationSent', 'Quotation sent', 'yesno'], ['quotationValue', 'Quotation value', 'money'],
  ]],
  ['From notes', [
    ['requirementReceived', 'Requirement', 'text'], ['objection', 'Objection', 'text'], ['sampleFeedback', 'Sample feedback', 'text'],
  ]],
];

const MAPS = { channel: ACTION_CHANNEL, outcome: ACTION_OUTCOME, sentiment: ACTION_SENTIMENT, status: ACTION_STATUS };

const sourced = (field) => (field?.sourceActionIds?.length || 0) + (field?.sourceNoteIds?.length || 0) > 0;
// 0 attempts and "no sample" are what an empty company answers, so they alone do not mean anything is recorded.
export const hasEngagement = (fields) => Object.values(fields || {}).some((field) => sourced(field) || ![null, undefined, '', 0, false].includes(field?.value));

// "125000.50" + "EUR" -> money; anything that is not a readable amount reads "Unknown".
function money(value) {
  const amount = value?.amount;
  if (amount === null || amount === undefined || amount === '' || !Number.isFinite(Number(amount))) return UNKNOWN;
  return moneyLabel(Number(amount), value.currency);
}

// The value as text. A value of an unexpected type reads "Unknown", never 0, "No" or raw data.
export function engagementText(kind, value) {
  if (kind === 'date') return (typeof value === 'string' && dateTimeLabel(value)) || UNKNOWN;
  if (kind === 'count') return Number.isInteger(value) ? value.toLocaleString() : UNKNOWN;
  if (kind === 'yesno') { if (typeof value !== 'boolean') return UNKNOWN; return value ? 'Yes' : 'No'; }
  if (kind === 'money') return money(value);
  if (Object.hasOwn(MAPS, kind)) return pick(MAPS[kind], value);
  return typeof value === 'string' && value ? value : UNKNOWN;
}
