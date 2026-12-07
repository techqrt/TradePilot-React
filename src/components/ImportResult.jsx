import { Link } from 'react-router-dom';
import ImportRows from './ImportRows.jsx';

const TABS = [['', 'All rows'], ['IMPORTED', 'Imported'], ['SKIPPED_ERROR', 'Skipped: errors'], ['SKIPPED_DUPLICATE', 'Skipped: duplicates'], ['FAILED', 'Failed']];

// Step 4: what happened to each row.
export default function ImportResult({ upload }) {
  const counts = { ALL: upload.rowCount, IMPORTED: upload.importedCount, FAILED: upload.failedCount };
  return (
    <div id="importResult">
      <div className="card p-3">
        <div className="panel-title">Import finished</div>
        <p className="small text-secondary mb-2"><b>{upload.fileName}</b></p>
        <div className="row g-2">
          <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Imported</div><div className="metric-number" id="importDone">{upload.importedCount}</div></div></div>
          <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Skipped</div><div className="metric-number" id="importSkipped">{upload.skippedCount}</div></div></div>
          <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Failed</div><div className="metric-number" id="importFailed">{upload.failedCount}</div></div></div>
          <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Rows in the file</div><div className="metric-number">{upload.rowCount}</div></div></div>
        </div>
        <p className="small text-secondary mt-3 mb-0">The new companies have not been researched. They show as pending in the scoring queue. To fix skipped rows, upload a corrected file with only those rows.</p>
        <div className="d-flex flex-wrap gap-2 mt-3">
          <Link className="btn btn-brand text-white" to="/companies" id="importToCompanies">Open the companies list</Link>
          <Link className="btn btn-outline-brand" to="/opportunity-scoring">Open the scoring queue</Link>
          <Link className="btn btn-outline-brand" to="/import-data" id="importAnother">Import another file</Link>
        </div>
      </div>
      <ImportRows upload={upload} tabs={TABS} counts={counts} />
    </div>
  );
}
