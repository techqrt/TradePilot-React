import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

// The loading, not-found and error states shared by the company page's sections. Returns nothing once the data is there.
export default function SectionState({ data, error, retry, loading }) {
  if (error?.status === 404) return <p className="small text-secondary mt-3 mb-0">This company was not found.</p>;
  if (error) {
    return (
      <div className="mt-3">
        <ApiErrorAlert error={error} />
        <button type="button" className="btn btn-sm btn-outline-brand mt-3 section-retry" onClick={retry}>Try again</button>
      </div>
    );
  }
  return data ? null : <LoadingState label={loading} />;
}
