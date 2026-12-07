import * as yup from 'yup';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_TYPE } from './action.js';
import { personId } from './people.js';

// What the person is doing with this form. The server's status follows it: SCHEDULE -> OPEN, DRAFT -> DRAFT, LOG -> DONE.
export const MODES = {
  SCHEDULE: { status: 'OPEN', label: 'Schedule a follow-up', hint: 'Needs a due time. It is assigned to you.' },
  DRAFT: { status: 'DRAFT', label: 'Save as a draft', hint: 'Keep it for later; no due time needed.' },
  LOG: { status: 'DONE', label: 'Log something that already happened', hint: 'Needs an outcome. The title is optional.' },
};
export const SENTIMENT = { POSITIVE: 'Positive', NEUTRAL: 'Neutral', NEGATIVE: 'Negative' };

const validDate = (value) => !value || !Number.isNaN(new Date(value).getTime());
const OUTCOME_MESSAGE = 'Logging an activity needs an outcome (Not applicable when there was no touchpoint)';
const money = /^\d{1,12}(\.\d{1,2})?$/;

// Shape and length rules in the server's wording. The mode decides which fields are required.
export const followupSchema = yup.object({
  mode: yup.string().oneOf(Object.keys(MODES)).required(),
  actionType: yup.string().oneOf(Object.keys(ACTION_TYPE), 'Choose a type.').required('Choose a type.'),
  title: yup.string().trim().max(255, 'Ensure this field has no more than 255 characters.')
    .when('mode', ([mode], schema) => (mode === 'LOG' ? schema : schema.required('A title is required (only a logged activity may leave it out)'))),
  subject: yup.string().trim().max(500, 'Ensure this field has no more than 500 characters.'),
  message: yup.string().max(10000, 'Ensure this field has no more than 10000 characters.'),
  priority: yup.string().oneOf(Object.keys(ACTION_PRIORITY)),
  channel: yup.string().oneOf(['', ...Object.keys(ACTION_CHANNEL)]),
  dueAt: yup.string().when('mode', ([mode], schema) => (mode === 'SCHEDULE'
    ? schema.required('Choose when it is due.').test('valid', 'Enter a valid date and time.', validDate)
    : schema)),
  outcome: yup.string().when('mode', ([mode], schema) => (mode === 'LOG'
    ? schema.required(OUTCOME_MESSAGE).oneOf(Object.keys(ACTION_OUTCOME), OUTCOME_MESSAGE)
    : schema)),
  responseSentiment: yup.string().oneOf(['', ...Object.keys(SENTIMENT)]),
  outcomeNote: yup.string().max(5000, 'Ensure this field has no more than 5000 characters.'),
  completedAt: yup.string().test('valid', 'Enter a valid date and time.', validDate)
    .test('past', 'That time is in the future.', (value) => !value || new Date(value).getTime() <= Date.now() + 60000),
  quotationValue: yup.string().trim().test('money', 'Use a number with at most 2 decimals, for example 2500.50.', (value) => !value || money.test(value))
    .test('needs-currency', 'A quotation value needs a currency.', function check(value) { return !value || Boolean((this.parent.quotationCurrency || '').trim()); }),
  quotationCurrency: yup.string().trim().test('code', 'Use the three-letter currency code, for example USD.', (value) => !value || /^[A-Za-z]{3}$/.test(value))
    .test('needs-value', 'Enter the quotation value too, or clear the currency.', function check(value) { return !value || Boolean((this.parent.quotationValue || '').trim()); }),
});

// Server field name -> form field name (company_id and contact_id are handled by the company and contact choices)
export const SERVER_FIELDS = {
  action_type: 'actionType', title: 'title', subject: 'subject', message: 'message', priority: 'priority', channel: 'channel', due_at: 'dueAt',
  outcome: 'outcome', response_sentiment: 'responseSentiment', outcome_note: 'outcomeNote', completed_at: 'completedAt',
  quotation_value: 'quotationValue', quotation_currency: 'quotationCurrency',
};

// The request body for the chosen mode. Only filled fields are sent; times go out as explicit UTC (a time without a zone is read as UTC).
export function bodyOf(values, { companyId, contactId, userId }) {
  const body = { company_id: companyId, action_type: values.actionType, status: MODES[values.mode].status, priority: values.priority };
  if (contactId) body.contact_id = contactId;
  const text = { title: values.title, subject: values.subject, message: values.message };
  Object.entries(text).forEach(([key, value]) => { if (value && value.trim()) body[key] = value.trim(); });
  if (values.channel) body.channel = values.channel;
  if (values.mode === 'SCHEDULE') {
    body.assigned_to_id = personId(values.assignee, userId) || userId;
    body.due_at = new Date(values.dueAt).toISOString();
  }
  if (values.mode === 'LOG') {
    body.outcome = values.outcome;
    if (values.responseSentiment) body.response_sentiment = values.responseSentiment;
    if (values.outcomeNote && values.outcomeNote.trim()) body.outcome_note = values.outcomeNote.trim();
    if (values.completedAt) body.completed_at = new Date(values.completedAt).toISOString();
  }
  if (values.actionType === 'SEND_QUOTATION' && values.quotationValue && values.quotationValue.trim()) {
    body.quotation_value = values.quotationValue.trim();
    body.quotation_currency = values.quotationCurrency.trim().toUpperCase();
  }
  return body;
}
