import * as yup from 'yup';
import { NOTE_TYPE } from './timeline.js';

export const NOTE_MAX = 5000;
// The server counts characters, so an emoji is one, not the two units JavaScript counts.
export const characters = (text) => [...String(text || '').trim()].length;

// Notes of these types feed the company's engagement summary (the newest one of each type is shown there).
export const SUMMARY_TYPES = new Set(['REQUIREMENT', 'OBJECTION', 'SAMPLE_FEEDBACK']);

export const noteSchema = yup.object({
  noteType: yup.string().oneOf(Object.keys(NOTE_TYPE), 'Choose a type.').required('Choose a type.'),
  content: yup.string()
    .test('written', 'Write the note.', (text) => characters(text) > 0)
    .test('length', `Use at most ${NOTE_MAX.toLocaleString()} characters.`, (text) => characters(text) <= NOTE_MAX),
  conflicting: yup.boolean(),
});

// server field name -> form field
export const NOTE_SERVER_FIELDS = { content: 'content', note_type: 'noteType', verification_status: 'conflicting' };
