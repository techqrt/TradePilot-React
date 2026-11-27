import * as yup from 'yup';

// The rules of the decision form (evidence/conflict/resolve). The server requires a note of 1 to 5,000 characters and exactly one
// choice: one of the conflict's claims, or "accept as unresolved".
export const NOTE_MAX = 5000;
export const UNRESOLVED = 'unresolved';

export const decisionSchema = yup.object({
  choice: yup.string().transform((value) => value || '').required('Choose a value, or leave it unresolved.'),
  note: yup.string().trim().required('Say why you decided this.')
    .test('length', `Use ${NOTE_MAX.toLocaleString()} characters or fewer.`, (value) => [...(value || '')].length <= NOTE_MAX),
});

export const decisionOf = (conflictId, { choice, note }) => ({ conflictId, claimId: choice === UNRESOLVED ? null : Number(choice), note });
