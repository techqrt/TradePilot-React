import { useState } from 'react';
import { UNKNOWN, dateLabel, market } from '../format/company.js';
import { safeUrl } from '../format/contact.js';
import { GAP_REASONS, enumLabel, dayLabel, isCleared, isEmptyValue, momentLabel, productParts } from '../format/profile.js';
import { EmailLink } from './ContactFields.jsx';
import { ClaimSource } from './ClaimParts.jsx';
import StatusBadge from './StatusBadge.jsx';
import { RUN_STATUS } from '../format/research.js';
import { TIER_LABEL } from '../format/pipeline.js';

const VERIFICATION_FIELD = 'people.decision_maker_verification';

const muted = (text) => <span className="text-secondary fw-normal">{text}</span>;

// One value, shown according to the field's data type. Everything is rendered as text; only http(s) URLs and
// well-formed email addresses become links.
function Single({ value, field }) {
  if (isEmptyValue(value)) return muted(UNKNOWN);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  // A calendar year is not a quantity: "2015", never "2,015".
  if (typeof value === 'number') return /_year$/.test(field.fieldKey) ? String(value) : value.toLocaleString(undefined, { maximumFractionDigits: 20 });
  if (typeof value === 'object') {
    return Object.entries(value).map(([key, entry]) => `${key}: ${typeof entry === 'object' ? JSON.stringify(entry) : entry}`).join(' · ') || muted(UNKNOWN);
  }
  const text = String(value);
  if (field.fieldKey === 'product.product_details') {
    const product = productParts(text);
    if (product) {
      return (
        <span className="product-line">
          <span className="product-name">{product.name}</span>
          <span className="product-parts">
            {product.parts.map((part, index) => (
              <span key={index} className="product-part">{index > 0 && ' · '}{part.label && <span className="product-label">{part.label} </span>}<span className="product-value">{part.value}</span></span>
            ))}
          </span>
        </span>
      );
    }
  }
  if (field.fieldKey === VERIFICATION_FIELD) return <StatusBadge status={text} />;
  // Filled from the current score and the latest research run since 2026-12-10: show the codes in words.
  if (field.fieldKey === 'opportunity.sales_priority' && Object.hasOwn(TIER_LABEL, text)) return TIER_LABEL[text];
  if (field.fieldKey === 'opportunity.research_status' && Object.hasOwn(RUN_STATUS, text)) return RUN_STATUS[text];
  switch (field.dataType) {
    case 'EMAIL': return <EmailLink value={text} />;
    case 'URL': {
      const href = safeUrl(text);
      return href ? <a href={href} target="_blank" rel="noopener noreferrer">{text}</a> : text;
    }
    case 'COUNTRY': return /^[A-Za-z]{2}$/.test(text) ? market(text) : text;
    case 'ENUM': return enumLabel(text);
    case 'DATE': return dayLabel(text);
    case 'DATETIME': return momentLabel(text);
    default: return <span style={{ whiteSpace: 'pre-wrap' }}>{text}</span>;
  }
}

// A company can have 50 or more entries in one list (product details): show the first ones and let the person open the rest.
const LIST_PREVIEW = 10;

function Value({ field }) {
  const [open, setOpen] = useState(false);
  if (isEmptyValue(field.value)) return field.hasRestrictedEvidence ? muted('Withheld (restricted source)') : muted(UNKNOWN);
  if (Array.isArray(field.value)) {
    const long = field.value.length > LIST_PREVIEW + 2;
    const shown = long && !open ? field.value.slice(0, LIST_PREVIEW) : field.value;
    return (
      <>
        <ul className="mb-0 ps-3" data-list-count={field.value.length}>
          {shown.map((entry, index) => <li key={index}><Single value={entry} field={field} /></li>)}
        </ul>
        {long && (
          <button type="button" className="btn btn-link btn-sm p-0 mt-1 list-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Show fewer' : `Show all ${field.value.length}`}
          </button>
        )}
      </>
    );
  }
  return <Single value={field.value} field={field} />;
}

export function GapLine({ gap }) {
  const reason = Object.hasOwn(GAP_REASONS, gap.reason) ? GAP_REASONS[gap.reason] : gap.reason;
  return <div className="profile-note text-secondary"><b>Research gap:</b> {reason}{gap.description ? `. ${gap.description}` : ''}</div>;
}

// `editButton` and `editor` are given only for the fields the sales team fills in; `editor` replaces the value while it is open.
// `notice` confirms the last change made here ("Saved." or "Cleared.").
export default function ProfileFieldCard({ field, editButton = null, editor = null, notice = '', claim = null }) {
  // A status is shown whenever the server sends one, and a value without a status reads "Unknown".
  const showStatus = Boolean(field.verificationStatus) || !isEmptyValue(field.value);
  const facts = [
    field.claimCount > 0 && `${field.claimCount} claim${field.claimCount === 1 ? '' : 's'}`,
    Number.isFinite(field.confidence) && `Confidence ${field.confidence}`,
    field.lastVerifiedAt && `Last verified ${dateLabel(field.lastVerifiedAt)}`,
  ].filter(Boolean);
  return (
    <div className="field-card" data-field-key={field.fieldKey}>
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div className="field-label">{field.label}</div>
        {!editor && editButton}
      </div>
      {editor || <div className="field-value"><Value field={field} /></div>}
      {!editor && isCleared(field) && <div className="profile-note text-secondary profile-cleared">The value was cleared.</div>}
      {notice && !editor && <div className="profile-note text-success fw-bold mt-1 profile-saved" role="status">{notice}</div>}
      {showStatus && (
        <div className="mt-1 profile-status">
          {field.fieldKey === VERIFICATION_FIELD && <span className="profile-note text-secondary me-1">Entry status:</span>}
          <StatusBadge status={field.verificationStatus} />
        </div>
      )}
      {field.hasConflict && <div className="mt-1"><span className="badge text-bg-danger">Open conflict</span></div>}
      {field.hasRestrictedEvidence && <div className="mt-1"><span className="badge text-bg-secondary">Restricted evidence</span></div>}
      {facts.length > 0 && <div className="profile-note text-secondary mt-1">{facts.join(' · ')}</div>}
      {claim && claim.sourceType !== 'USER_ENTRY' && !editor && <div className="profile-note profile-source mt-1"><ClaimSource claim={claim} /></div>}
      {(field.openGaps || []).map((gap) => <GapLine key={gap.gapId} gap={gap} />)}
      {field.dictionaryStatus && field.dictionaryStatus !== 'APPROVED' && <div className="mt-1"><span className="badge text-bg-warning">Draft field</span></div>}
    </div>
  );
}
