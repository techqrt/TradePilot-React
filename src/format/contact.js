import { UNKNOWN } from './company.js';

// Enum labels for the contact fields. A value the screen does not know reads "Unknown".
export const SENIORITY = { C_LEVEL: 'C-level', VP: 'VP', DIRECTOR: 'Director', MANAGER: 'Manager', OTHER: 'Other' };
export const BUYING_ROLE = {
  ECONOMIC_BUYER: 'Economic buyer', PROCUREMENT_BUYER: 'Procurement buyer', CATEGORY_BUYER: 'Category buyer',
  TECHNICAL_INFLUENCER: 'Technical influencer', FINAL_APPROVER: 'Final approver', EXECUTIVE: 'Executive', OTHER: 'Other',
};
export const DEPARTMENT = { EXECUTIVE: 'Executive', PROCUREMENT: 'Procurement', SOURCING: 'Sourcing', PRODUCT: 'Product', CATEGORY: 'Category', QUALITY: 'Quality', OTHER: 'Other' };
export const INFLUENCE = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
export const CHANNEL = { EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting' };
export const DO_NOT_CONTACT = { true: 'Do not contact', false: 'May be contacted' };

export const DATA_ORIGIN = { USER_ENTERED: 'Entered by a person', APOLLO: 'Apollo', PUBLIC_WEB: 'Public web' };

// The list filters (the server combines them). `param` names are in api/contacts.js. "Added by" is not here: it needs the people list.
export const FILTERS = {
  seniority: { label: 'Seniority', options: SENIORITY },
  department: { label: 'Department', options: DEPARTMENT },
  buyingRole: { label: 'Buying role', options: BUYING_ROLE },
  influenceLevel: { label: 'Influence', options: INFLUENCE },
  preferredChannel: { label: 'Preferred channel', options: CHANNEL },
  dataOrigin: { label: 'Source', options: DATA_ORIGIN },
  doNotContact: { label: 'Contact permission', options: DO_NOT_CONTACT },
};
export const NO_CONTACT_FILTERS = { seniority: '', department: '', buyingRole: '', influenceLevel: '', preferredChannel: '', dataOrigin: '', doNotContact: '', createdById: '' };

export const label = (map, value) => (value && Object.hasOwn(map, value) ? map[value] : UNKNOWN);

// "COMPANY_WEB" -> "Company web". The set of data origins is not documented, so any text is humanised.
export function humanize(value) {
  if (!value) return UNKNOWN;
  const text = String(value).replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Only http(s) links are ever turned into <a href>, so a stored "javascript:" URL stays plain text.
export function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

export const EMAIL_SHAPE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
