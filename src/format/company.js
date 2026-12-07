// Display helpers shared by the Companies list and the company detail. Missing values read
// "Unknown" (or "Unassigned" for a missing owner), never a zero or a blank that looks like a fact.
export const UNKNOWN = 'Unknown';

export const KIND_LABELS = { COMPANY: 'Company', BRAND: 'Brand', BOTH: 'Both', UNRESOLVED: 'Unresolved' };
export const kindLabel = (kind) => KIND_LABELS[kind] || UNKNOWN;

const regionNames = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; }
})();

// "US" -> "🇺🇸 United States"
export function market(code) {
  if (!code) return UNKNOWN;
  const upper = String(code).toUpperCase();
  const flag = /^[A-Z]{2}$/.test(upper) ? String.fromCodePoint(...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)) : '';
  let name = upper;
  try { name = regionNames?.of(upper) || upper; } catch { /* keep the code */ }
  return `${flag} ${name}`.trim();
}

export const ownerLabel = (company) => company.ownerName || (company.ownerId ? `User #${company.ownerId}` : 'Unassigned');
// Who added the record. A company can be created by one person and owned by another, or by nobody.
export const creatorLabel = (company) => company.createdByName || (company.createdById ? `User #${company.createdById}` : UNKNOWN);
// Who a contact was added by / a run was requested by: the name the server sends, else the id, else Unknown.
export const personName = (name, id) => name || (id ? `User #${id}` : UNKNOWN);
export const dateLabel = (iso) => (iso ? new Date(iso).toLocaleDateString() : UNKNOWN);
// List-only figures. A null score means no number to show (never scored, or not enough data); it is never 0.
export const contactCountLabel = (count) => (Number.isInteger(count) ? count.toLocaleString() : UNKNOWN);
export const currentScoreLabel = (score) => {
  if (score === null) return 'No score';
  return Number.isFinite(score) ? String(score) : UNKNOWN;
};
export const confidenceLabel = (value) => (Number.isInteger(value) ? String(value) : UNKNOWN);

export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  return words.length ? words.slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() : '?';
}
