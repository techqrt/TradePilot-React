import * as yup from 'yup';
import { BUYING_ROLE, CHANNEL, DEPARTMENT, EMAIL_SHAPE, INFLUENCE, SENIORITY, safeUrl } from './contact.js';

const MAX = 'Ensure this field has no more than 255 characters.';

// Shape and length rules in the server's wording, shared by Add contact and Edit contact. The server accepts http, https, ftp
// and ftps URLs; the screen only takes http(s) because that is the only kind the app ever turns into a link.
export const contactSchema = yup.object({
  fullName: yup.string().trim().required('This field is required.').max(255, MAX),
  jobTitle: yup.string().trim().max(255, MAX),
  seniority: yup.string().oneOf(['', ...Object.keys(SENIORITY)]),
  department: yup.string().oneOf(['', ...Object.keys(DEPARTMENT)]),
  buyingRole: yup.string().oneOf(['', ...Object.keys(BUYING_ROLE)]),
  influenceLevel: yup.string().oneOf(['', ...Object.keys(INFLUENCE)]),
  email: yup.string().trim().max(254, 'Ensure this field has no more than 254 characters.').test('email', 'Enter a valid email address.', (value) => !value || EMAIL_SHAPE.test(value)),
  phone: yup.string().trim().max(50, 'Ensure this field has no more than 50 characters.'),
  linkedinUrl: yup.string().trim().max(500, 'Ensure this field has no more than 500 characters.').test('url', 'Enter a valid web address starting with https://', (value) => !value || Boolean(safeUrl(value))),
  preferredChannel: yup.string().oneOf(['', ...Object.keys(CHANNEL)]),
  externalRef: yup.string().trim().max(255, MAX),
  doNotContact: yup.boolean(),
});

// Server field name -> form field name (company_id is handled by the company choice on Add)
export const SERVER_FIELDS = {
  full_name: 'fullName', job_title: 'jobTitle', seniority: 'seniority', department: 'department', buying_role: 'buyingRole', influence_level: 'influenceLevel',
  email: 'email', phone: 'phone', linkedin_url: 'linkedinUrl', preferred_channel: 'preferredChannel', external_ref: 'externalRef', do_not_contact: 'doNotContact',
};

// request field -> [form field, text field?]. The API clears a field with null; an enum can only be cleared with null
// (an empty string is a 400), so every cleared field is sent as null.
const OPTIONAL = [
  ['job_title', 'jobTitle'], ['seniority', 'seniority'], ['department', 'department'], ['buying_role', 'buyingRole'], ['influence_level', 'influenceLevel'],
  ['email', 'email'], ['phone', 'phone'], ['linkedin_url', 'linkedinUrl'], ['preferred_channel', 'preferredChannel'], ['external_ref', 'externalRef'],
];

// The form values of a contact as they are first shown.
export const valuesOf = (contact) => ({
  fullName: contact.fullName || '', jobTitle: contact.jobTitle || '', seniority: contact.seniority || '', department: contact.department || '',
  buyingRole: contact.buyingRole || '', influenceLevel: contact.influenceLevel || '', email: contact.email || '', phone: contact.phone || '',
  linkedinUrl: contact.linkedinUrl || '', preferredChannel: contact.preferredChannel || '', externalRef: contact.externalRef || '', doNotContact: contact.doNotContact === true,
});

// Only the fields that differ from the loaded contact. A cleared field is sent as null, the name can never be cleared, an update
// with nothing in it is a 400, and the server lower-cases emails, so an email that only differs in capitals is not a change.
export function changesOf(values, contact) {
  const body = {};
  const name = (values.fullName || '').trim();
  if (name && name !== contact.fullName) body.full_name = name;
  OPTIONAL.forEach(([field, key]) => {
    const now = (values[key] || '').trim();
    const was = contact[key] || '';
    const same = key === 'email' ? now.toLowerCase() === was.toLowerCase() : now === was;
    if (!same) body[field] = now || null;
  });
  if (Boolean(values.doNotContact) !== (contact.doNotContact === true)) body.do_not_contact = Boolean(values.doNotContact);
  return body;
}
