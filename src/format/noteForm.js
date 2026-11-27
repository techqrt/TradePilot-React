import * as yup from 'yup';
import { NOTE_TYPE } from './timeline.js';

export const NOTE_MAX = 5000;
// The server counts characters, so an emoji is one, not the two units JavaScript counts.
export const characters = (text) => [...String(text || '').trim()].length;

// Notes of these types feed the company's engagement summary (the newest one of each type is shown there).
export const SUMMARY_TYPES = new Set(['REQUIREMENT', 'OBJECTION', 'SAMPLE_FEEDBACK']);

// `keptType` is the type a note already has, which stays acceptable even if this screen does not know it.
export const noteSchema = (keptType) => yup.object({
  noteType: yup.string().oneOf([...Object.keys(NOTE_TYPE), ...(keptType ? [keptType] : [])], 'Choose a type.').required('Choose a type.'),
  content: yup.string()
    .test('written', 'Write the note.', (text) => characters(text) > 0)
    .test('length', `Use at most ${NOTE_MAX.toLocaleString()} characters.`, (text) => characters(text) <= NOTE_MAX),
  conflicting: yup.boolean(),
});

// server field name -> form field
export const NOTE_SERVER_FIELDS = { content: 'content', note_type: 'noteType', verification_status: 'conflicting' };

// The form's starting values for a note from the history. A text box keeps line ends as "\n".
export const valuesOf = (note) => ({
  noteType: note?.noteType || 'GENERAL',
  content: note ? String(note.content || '').replace(/\r\n?/g, '\n') : '',
  conflicting: note?.verificationStatus === 'CONFLICTING',
});

// Only what differs from the stored note, as the update body expects it. An untouched status (a VERIFIED one included) is never sent.
export function changesOf(note, values) {
  const was = valuesOf(note);
  const changes = {};
  if (String(values.content || '').trim() !== was.content.trim()) changes.content = String(values.content || '').trim();
  if (values.noteType !== was.noteType) changes.note_type = values.noteType;
  if (Boolean(values.conflicting) !== was.conflicting) changes.verification_status = values.conflicting ? 'CONFLICTING' : 'USER_PROVIDED';
  return changes;
}
