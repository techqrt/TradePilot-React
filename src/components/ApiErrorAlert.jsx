// Shows an ApiError's message and any list-level errors. Field-level errors belong next to
// their fields, so they are not repeated here. The request id is for the console, never the UI.
export default function ApiErrorAlert({ error }) {
  if (!error) return null;
  const details = (error.errors || []).filter((text) => text && text !== error.message);
  return (
    <div className="alert alert-danger small mb-0 mt-3" role="alert">
      <div className="fw-semibold">{error.message}</div>
      {details.length > 0 && (
        <ul className="mb-0 ps-3">
          {details.map((text) => <li key={text}>{text}</li>)}
        </ul>
      )}
    </div>
  );
}
