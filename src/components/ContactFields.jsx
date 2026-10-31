import { UNKNOWN } from '../format/company.js';
import { EMAIL_SHAPE, safeUrl } from '../format/contact.js';

// An address becomes a mailto: link only if it looks like an email; anything else stays plain text.
export function EmailLink({ value }) {
  if (!value) return UNKNOWN;
  return EMAIL_SHAPE.test(value) ? <a href={`mailto:${value}`}>{value}</a> : <span>{value}</span>;
}

// Only http(s) URLs become links, and they open safely.
export function LinkedInLink({ value }) {
  const href = safeUrl(value);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">LinkedIn</a> : null;
}
