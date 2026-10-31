// The only verification statuses the API uses. A value is shown as verified only when the API says so;
// anything else (missing, or a status this screen does not know) reads "Unknown" and is never given
// one of the five labels, so the UI cannot invent a sixth meaning or promote a value.
const STATUSES = {
  VERIFIED: { label: 'Verified', pill: 'pill-green', hint: 'Checked against a trusted source' },
  USER_PROVIDED: { label: 'User-provided', pill: 'pill-blue', hint: 'Entered by a person, not checked against a source' },
  INFERRED: { label: 'Inferred', pill: 'pill-purple', hint: 'Derived by the system, not confirmed' },
  UNVERIFIED: { label: 'Unverified', pill: 'pill-grey', hint: 'Not checked' },
  CONFLICTING: { label: 'Conflicting', pill: 'pill-red', hint: 'Sources disagree' },
};

export default function StatusBadge({ status }) {
  const known = Object.hasOwn(STATUSES, status) ? STATUSES[status] : null;
  if (!known) return <span className="pill pill-grey" title="The server did not report a known status">Unknown</span>;
  return <span className={`pill ${known.pill}`} title={known.hint}>{known.label}</span>;
}
