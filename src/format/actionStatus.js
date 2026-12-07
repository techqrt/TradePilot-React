import * as yup from 'yup';
import { ACTION_OUTCOME } from './action.js';
import { SENTIMENT } from './actionForm.js';
import { personId } from './people.js';

// The moves the server allows (anything else is a 409). Nothing moves back to DRAFT and IN_PROGRESS never goes back to OPEN.
export const TRANSITIONS = {
  DRAFT: ['OPEN', 'CANCELLED'],
  OPEN: ['IN_PROGRESS', 'DONE', 'CANCELLED'],
  IN_PROGRESS: ['DONE', 'CANCELLED'],
  DONE: ['OPEN'],
  CANCELLED: ['OPEN'],
};
export const MOVE_LABEL = {
  OPEN: 'Schedule it (open)', IN_PROGRESS: 'Start it (in progress)', DONE: 'Mark it done', CANCELLED: 'Cancel it',
};
export const isReopen = (from, to) => to === 'OPEN' && (from === 'DONE' || from === 'CANCELLED');

const REASON = 'Reopening an action needs a reason';
const OUTCOME = 'An action needs an outcome before it is done (Not applicable when there was no touchpoint)';
const validDate = (value) => !Number.isNaN(new Date(value).getTime());

// Shape rules in the server's wording; `from` is the follow-up's current status.
export const statusSchema = (from) => yup.object({
  target: yup.string().oneOf(TRANSITIONS[from] || [], 'Choose what to do.').required('Choose what to do.'),
  dueAt: yup.string().when('target', ([target], schema) => (target === 'OPEN'
    ? schema.required('A scheduled action needs a due time').test('valid', 'Enter a valid date and time.', validDate)
    : schema)),
  assignee: yup.string().test('person', 'Choose a person from the list.', (value) => ['keep', 'me'].includes(value) || /^[1-9]\d{0,14}$/.test(value || '')),
  outcome: yup.string().when('target', ([target], schema) => (target === 'DONE'
    ? schema.required(OUTCOME).oneOf(Object.keys(ACTION_OUTCOME), OUTCOME)
    : schema)),
  responseSentiment: yup.string().oneOf(['', ...Object.keys(SENTIMENT)]),
  note: yup.string().max(5000, 'Ensure this field has no more than 5000 characters.')
    .when('target', ([target], schema) => (isReopen(from, target) ? schema.test('reason', REASON, (value) => Boolean((value || '').trim())) : schema)),
});

// Server field name -> form field name
export const STATUS_SERVER_FIELDS = { status: 'target', due_at: 'dueAt', outcome: 'outcome', response_sentiment: 'responseSentiment', outcome_note: 'note', assigned_to_id: 'assignee' };

// The request body for the chosen move. Times go out as explicit UTC. An assignee is only sent when it changes or when there is none yet.
export function statusBody(values, action, userId) {
  const body = { action_id: action.actionId, status: values.target };
  const note = (values.note || '').trim();
  if (values.target === 'OPEN') {
    // The input is prefilled to the minute, so an UNCHANGED due time is left out: the server keeps the stored one (seconds included).
    if (!action.dueAt || values.dueAt !== toLocalInput(action.dueAt)) body.due_at = new Date(values.dueAt).toISOString();
    // 'keep' keeps the current assignee, or means "me" when nobody is assigned yet.
    const picked = personId(values.assignee, userId);
    if (picked) body.assigned_to_id = picked;
    else if (!action.assignedToId) body.assigned_to_id = userId;
    if (isReopen(action.status, 'OPEN')) body.outcome_note = note;
  }
  if (values.target === 'DONE') {
    body.outcome = values.outcome;
    if (values.responseSentiment) body.response_sentiment = values.responseSentiment;
    if (note) body.outcome_note = note;
  }
  if (values.target === 'CANCELLED' && note) body.outcome_note = note;
  return body;
}

// An ISO time as the value of a datetime-local input (the viewer's zone), or ''.
export function toLocalInput(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
