export default function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="d-flex align-items-center justify-content-center gap-2 text-secondary p-5" role="status" aria-live="polite">
      <span className="spinner-border spinner-border-sm" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
