import * as yup from 'yup';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_TYPE } from './action.js';
import { SENTIMENT } from './actionForm.js';
import { toLocalInput } from './actionStatus.js';
import { personId } from './people.js';

const money = /^\d{1,12}(\.\d{1,2})?$/;
const validDate = (value) => !value || !Number.isNaN(new Date(value).getTime());
export const needsDue = (status) => status === 'OPEN' || status === 'IN_PROGRESS'; // clearing it there is a server 500, so a due time is required

// The form values of a follow-up as they are first shown.
export const valuesOf = (action) => ({
  actionType: action.actionType, title: action.title || '', channel: action.channel || '', priority: action.priority, subject: action.subject || '', message: action.message || '',
  contactId: action.contactId ? String(action.contactId) : '', dueAt: toLocalInput(action.dueAt), assignee: 'keep', outcome: action.outcome || '', responseSentiment: action.responseSentiment || '',
  outcomeNote: action.outcomeNote || '', quotationValue: action.quotationValue === null || action.quotationValue === undefined ? '' : String(action.quotationValue), quotationCurrency: action.quotationCurrency || '',
});

// Shape and length rules in the server's wording; `status` is the follow-up's current status (it decides what is required).
export const editSchema = (status) => yup.object({
  actionType: yup.string().oneOf(Object.keys(ACTION_TYPE), 'Choose a type.').required('Choose a type.'),
  title: yup.string().trim().required('A title is required (only a logged activity may leave it out)').max(255, 'Ensure this field has no more than 255 characters.'),
  channel: yup.string().oneOf(['', ...Object.keys(ACTION_CHANNEL)]),
  priority: yup.string().oneOf(Object.keys(ACTION_PRIORITY)),
  subject: yup.string().trim().max(500, 'Ensure this field has no more than 500 characters.'),
  message: yup.string().max(10000, 'Ensure this field has no more than 10000 characters.'),
  contactId: yup.string(),
  dueAt: yup.string().test('valid', 'Enter a valid date and time.', validDate).test('needed', 'A scheduled action needs a due time', (value) => !needsDue(status) || Boolean(value)),
  assignee: yup.string().test('person', 'Choose a person from the list.', (value) => ['keep', 'me', 'none'].includes(value) || /^[1-9]\d{0,14}$/.test(value || '')),
  outcome: yup.string().oneOf(['', ...Object.keys(ACTION_OUTCOME)]).test('needed', 'A finished action needs an outcome', (value) => status !== 'DONE' || Boolean(value)),
  responseSentiment: yup.string().oneOf(['', ...Object.keys(SENTIMENT)]),
  outcomeNote: yup.string().max(5000, 'Ensure this field has no more than 5000 characters.'),
  quotationValue: yup.string().trim().test('money', 'Use a number with at most 2 decimals, for example 2500.50.', (value) => !value || money.test(value))
    .test('needs-currency', 'A quotation value needs a currency.', function check(value) { return !value || Boolean((this.parent.quotationCurrency || '').trim()); }),
  quotationCurrency: yup.string().trim().test('code', 'Use the three-letter currency code, for example USD.', (value) => !value || /^[A-Za-z]{3}$/.test(value))
    .test('needs-value', 'Enter the quotation value too, or clear the currency.', function check(value) { return !value || Boolean((this.parent.quotationValue || '').trim()); }),
});

// Server field name -> form field name
export const EDIT_SERVER_FIELDS = {
  action_type: 'actionType', title: 'title', channel: 'channel', priority: 'priority', subject: 'subject', message: 'message', contact_id: 'contactId', due_at: 'dueAt',
  assigned_to_id: 'assignee', outcome: 'outcome', response_sentiment: 'responseSentiment', outcome_note: 'outcomeNote', quotation_value: 'quotationValue', quotation_currency: 'quotationCurrency',
};

// Only the fields that differ from the loaded follow-up. A cleared field goes out as null; the due time only when the user changed the prefilled one
// (it is to the minute) and never as null for an open or in-progress follow-up (server 500); the quotation is wiped when the type moves away from it.
export function changesOf(values, action, userId) {
  const body = {};
  const title = (values.title || '').trim();
  if (title && title !== action.title) body.title = title;
  if (values.actionType && values.actionType !== action.actionType) body.action_type = values.actionType;
  if (values.priority && values.priority !== action.priority) body.priority = values.priority;
  if ((values.channel || '') !== (action.channel || '')) body.channel = values.channel || null;
  const subject = (values.subject || '').trim();
  if (subject !== (action.subject || '')) body.subject = subject || null;
  const message = (values.message || '').trim();
  if (message !== (action.message || '').trim()) body.message = message || null;
  if ((values.contactId || '') !== (action.contactId ? String(action.contactId) : '')) body.contact_id = values.contactId ? Number(values.contactId) : null;
  const was = toLocalInput(action.dueAt);
  if ((values.dueAt || '') !== was) {
    if (values.dueAt) body.due_at = new Date(values.dueAt).toISOString();
    else if (!needsDue(action.status)) body.due_at = null;
  }
  const picked = personId(values.assignee, userId);
  if (picked && action.assignedToId !== picked) body.assigned_to_id = picked;
  if (values.assignee === 'none' && action.assignedToId) body.assigned_to_id = null;
  if (action.status === 'DONE') {
    if ((values.outcome || '') !== (action.outcome || '') && values.outcome) body.outcome = values.outcome;
    if ((values.responseSentiment || '') !== (action.responseSentiment || '')) body.response_sentiment = values.responseSentiment || null;
    const note = (values.outcomeNote || '').trim();
    if (note !== (action.outcomeNote || '')) body.outcome_note = note || null;
  }
  const leavingQuotation = action.actionType === 'SEND_QUOTATION' && values.actionType !== 'SEND_QUOTATION';
  if (leavingQuotation) {
    if (action.quotationValue !== null && action.quotationValue !== undefined) body.quotation_value = null;
    if (action.quotationCurrency) body.quotation_currency = null;
  } else if (values.actionType === 'SEND_QUOTATION') {
    const value = (values.quotationValue || '').trim();
    const currency = (values.quotationCurrency || '').trim().toUpperCase();
    const wasValue = action.quotationValue === null || action.quotationValue === undefined ? '' : action.quotationValue;
    if ((value === '' ? '' : Number(value)) !== wasValue) body.quotation_value = value || null;
    if (currency !== (action.quotationCurrency || '')) body.quotation_currency = currency || null;
  }
  return body;
}
