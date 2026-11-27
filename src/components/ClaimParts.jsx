import { UNKNOWN } from '../format/company.js';
import { safeUrl } from '../format/contact.js';
import { isEmptyValue } from '../format/profile.js';

// The value and the source of one evidence claim, shown the same way in the evidence list and in a conflict.
export function ClaimValue({ claim }) {
  const { value } = claim;
  if (isEmptyValue(value)) return <div className="claim-value text-secondary">{claim.sourceType === 'USER_ENTRY' ? 'Emptied: no value' : UNKNOWN}</div>;
  if (Array.isArray(value)) return <ul className="claim-value mb-0 ps-3">{value.map((entry, index) => <li key={index}>{typeof entry === 'object' ? JSON.stringify(entry) : String(entry)}</li>)}</ul>;
  if (typeof value === 'boolean') return <div className="claim-value">{value ? 'Yes' : 'No'}</div>;
  return <div className="claim-value">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</div>;
}

// A link only for a web address; a value a person typed has no source to show.
export function ClaimSource({ claim }) {
  if (claim.sourceType === 'USER_ENTRY') return null;
  const href = safeUrl(claim.sourceUrl);
  const title = claim.sourceTitle || claim.sourcePublisher || claim.sourceUrl;
  return <div className="claim-source">{title ? (href ? <a href={href} target="_blank" rel="noopener noreferrer">{title}</a> : title) : 'Source not recorded'}</div>;
}
