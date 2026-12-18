import * as yup from 'yup';
import { characters } from './noteForm.js';

// The optional details only company/create takes (Add company; an existing company has no place to send them on Edit).
export const NOTES_TYPES = {
  SALES_NOTES: 'Sales notes',
  ENQUIRY: 'Enquiry',
  EMAIL_THREAD: 'Email thread',
  WHATSAPP_THREAD: 'WhatsApp thread',
  MEETING_NOTES: 'Meeting notes',
};

const limit = (max) => yup.string()
  .test('length', `Use at most ${max.toLocaleString('en-US')} characters.`, (text) => characters(text) <= max);
const filled = (value) => Boolean(String(value || '').trim());

export const intakeRules = {
  brandName: limit(255),
  // The server makes a contact only when it has a name: an email or phone alone would not become one.
  contactName: limit(255).test('needed', "Enter the contact's name to save the email or phone as a contact.",
    function needed(name) { return filled(name) || !(filled(this.parent.contactEmail) || filled(this.parent.contactPhone)); }),
  contactEmail: yup.string().trim().email('Enter a valid email address.').max(254, 'Use at most 254 characters.'),
  contactPhone: limit(50),
  notesType: yup.string().oneOf(['', ...Object.keys(NOTES_TYPES)]),
  // A type says what the notes are, so without notes it would be dropped.
  notesText: limit(5000).test('needed', 'Write the notes, or set the notes type back to Not set.',
    function needed(text) { return filled(text) || !this.parent.notesType; }),
  researchObjective: limit(1000),
};

const FIELDS = {
  brandName: 'brand_name',
  contactName: 'contact_name',
  contactEmail: 'contact_email',
  contactPhone: 'contact_phone',
  notesType: 'notes_type',
  notesText: 'notes_text',
  researchObjective: 'research_objective',
};

export const intakeDefaults = Object.fromEntries(Object.keys(FIELDS).map((field) => [field, '']));
// server field name -> form field name
export const INTAKE_SERVER_FIELDS = Object.fromEntries(Object.entries(FIELDS).map(([field, name]) => [name, field]));

// Only what was filled in, trimmed.
export function intakeBodyOf(values) {
  return Object.fromEntries(Object.entries(FIELDS)
    .map(([field, name]) => [name, String(values[field] || '').trim()])
    .filter(([, value]) => value));
}
