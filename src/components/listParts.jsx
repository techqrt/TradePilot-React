// Pieces shared by the server-driven lists (companies, contacts).

export function SortHeader({ field, label, sortBy, sortOrder, onSort }) {
  const active = sortBy === field;
  return (
    <th aria-sort={active ? (sortOrder === 'desc' ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="btn btn-link p-0 text-reset fw-semibold text-decoration-none" onClick={() => onSort(field)}>
        {label}{active ? (sortOrder === 'desc' ? ' ▼' : ' ▲') : ''}
      </button>
    </th>
  );
}

// "Showing 1–10 of 23   Previous  Page 1 of 3  Next"
export function Pager({ result, rows, limit, loading, rangeId, onPrevious, onNext }) {
  const first = rows.length ? (result.presentPage - 1) * limit + 1 : 0;
  return (
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 p-3 border-top small">
      <span className="text-secondary" id={rangeId}>Showing {first}–{first + rows.length - 1} of {result.totalCount.toLocaleString()}</span>
      <div className="d-flex align-items-center gap-2">
        <button type="button" className="btn btn-sm btn-outline-brand" disabled={loading || result.presentPage <= 1} onClick={onPrevious}>Previous</button>
        <span>Page {result.presentPage} of {result.totalPage}</span>
        <button type="button" className="btn btn-sm btn-outline-brand" disabled={loading || result.presentPage >= result.totalPage} onClick={onNext}>Next</button>
      </div>
    </div>
  );
}
