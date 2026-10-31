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

// The list API accepts ONE filter_key/filter_value pair, so the screen offers one filter at a time.
export const FILTERS = {
  seniority: { label: 'Seniority', options: SENIORITY },
  buyingRole: { label: 'Buying role', options: BUYING_ROLE },
  department: { label: 'Department', options: DEPARTMENT },
  influenceLevel: { label: 'Influence', options: INFLUENCE },
  preferredChannel: { label: 'Preferred channel', options: CHANNEL },
  doNotContact: { label: 'Contact permission', options: DO_NOT_CONTACT },
};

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
