import { UNKNOWN } from './company.js';

export const STATE = {
  RESOLVED: ['Resolved', 'pill-green'], NEEDS_REVIEW: ['Needs review', 'pill-yellow'], NO_CANDIDATES: ['No candidates', 'pill-grey'],
};
export const stateLabel = (state) => (Object.hasOwn(STATE, state) ? STATE[state] : [UNKNOWN, 'pill-grey']);

export const LINK = { PRIMARY: ['Confirmed', 'pill-green'], CANDIDATE: ['Candidate', 'pill-yellow'], REJECTED: ['Rejected', 'pill-grey'] };
export const linkLabel = (type) => (Object.hasOwn(LINK, type) ? LINK[type] : [UNKNOWN, 'pill-grey']);

// Why an entity may match: each reason is true, false, or null (nothing to compare: say "not known", never a mismatch).
const REASONS = [
  ['nameMatches', 'Name', 'matches', 'differs'],
  ['countryMatches', 'Country', 'matches', 'differs'],
  ['entityActive', 'Registry status', 'active', 'not active'],
  ['registrationIssued', 'Registration', 'issued', 'not issued'],
];
export function matchReasons(reasons) {
  return REASONS.map(([key, label, yes, no]) => {
    const value = reasons && typeof reasons === 'object' ? reasons[key] : undefined;
    if (value === true) return { key, label, text: yes, tone: 'good' };
    if (value === false) return { key, label, text: no, tone: 'bad' };
    return { key, label, text: 'not known', tone: 'none' };
  });
}

export const ALIAS_TYPE = {
  LEGAL_NAME: 'Legal name', TRADING_NAME: 'Trading name', BRAND: 'Brand', FORMER_NAME: 'Former name', DOMAIN: 'Domain', WEBSITE_URL: 'Website', SOCIAL_HANDLE: 'Social handle',
};
// Read from the side of the row's `companyId` (the subject): "<companyName> <text> <related name>", whichever company the page is about.
// `direction` only says where it was recorded: on this company (OUTGOING) or on the other one, pointing here (INCOMING).
export const RELATION = {
  PARENT_OF: 'is the parent of', SUBSIDIARY_OF: 'is a subsidiary of', BRAND_OF: 'is a brand of', DUPLICATE_OF: 'is a duplicate of',
  CUSTOMER_OF: 'is a customer of', SUPPLIER_OF: 'is a supplier of', RETAIL_PARTNER: 'is a retail partner of', DISTRIBUTOR_OF: 'is a distributor of',
  COMPETITOR_OF: 'is a competitor of', PARTNER_OF: 'is a partner of',
};
export const relationText = (row) => (Object.hasOwn(RELATION, row.relationshipType) ? RELATION[row.relationshipType] : UNKNOWN);
export const SCOPE = { ONLINE_LISTING: 'Online listing', PHYSICAL_STORE: 'Physical store', BOTH: 'Online and physical', UNKNOWN: 'Not known' };
