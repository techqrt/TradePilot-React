import { personLabel } from '../format/people.js';

// <option>s for a person picker: everyone except `exceptId` (the person the form already offers as "keep" or "me").
export default function UserOptions({ users, exceptId }) {
  return users.filter((person) => person.userId !== exceptId).map((person) => (
    <option key={person.userId} value={String(person.userId)}>{personLabel(person)}</option>
  ));
}
