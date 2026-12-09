// Shown when the server says the record was changed by someone (or something) else after it was opened. Nothing was saved. The person reloads the
// latest version and makes the change again; the form never re-sends their old edit on top of the new version.
export default function StaleNotice({ onReload }) {
  return (
    <div className="alert alert-warning small mt-3 mb-2" role="alert" id="staleNotice">
      <b>This record was changed after you opened it, so your change was not saved.</b> Reload to see the latest version, then make your change again.
      <div className="mt-2"><button type="button" className="btn btn-sm btn-outline-brand" id="staleReload" onClick={onReload}>Reload the latest version</button></div>
    </div>
  );
}
