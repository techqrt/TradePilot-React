import { RELATION, ALIAS_TYPE } from './resolution.js';
import { UNKNOWN } from './company.js';

export const aliasTypeLabel = (type) => (Object.hasOwn(ALIAS_TYPE, type) ? ALIAS_TYPE[type] : UNKNOWN);

export const DUPLICATE_REASON = { SAME_WEBSITE: 'Same website', SAME_NAME_AND_COUNTRY: 'Same name and country' };
export const duplicateReason = (reason) => (Object.hasOwn(DUPLICATE_REASON, reason) ? DUPLICATE_REASON[reason] : UNKNOWN);

// What a registry parent or subsidiary row is called. The registry's own wording for the kind of tie is not shown: only the position.
export const registryLine = (entity) => {
  const parts = [entity?.legalName || UNKNOWN];
  if (entity?.jurisdiction) parts.push(entity.jurisdiction);
  return parts;
};

// A group link read as a sentence about THIS company. The relation is read from the side of the company it was recorded on:
// OUTGOING = "this company <relation> other", INCOMING = "other <relation> this company". An unknown type or direction gives no sentence.
export function linkSentence(link) {
  if (!link || !Object.hasOwn(RELATION, link.relationshipType)) return null;
  if (link.direction === 'OUTGOING') return { subject: 'This company', text: RELATION[link.relationshipType], object: link.otherName || UNKNOWN, objectId: link.otherCompanyId, subjectFirst: true };
  if (link.direction === 'INCOMING') return { subject: link.otherName || UNKNOWN, subjectId: link.otherCompanyId, text: RELATION[link.relationshipType], object: 'this company', subjectFirst: false };
  return null;
}

// Counts for "showing N of M". The server lists at most 10 and sends the whole count; a count that is not a whole number is unknown.
export function duplicateCounts(identity) {
  const listed = Array.isArray(identity?.possibleDuplicates) ? identity.possibleDuplicates.length : null;
  const total = Number.isInteger(identity?.possibleDuplicateCount) ? identity.possibleDuplicateCount : null;
  return { listed, total };
}
