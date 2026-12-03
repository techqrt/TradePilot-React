import { loadClaims } from '../api/evidence.js';
import { safeUrl } from '../format/contact.js';
import { coverage, pagesUsed } from '../format/evidence.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import SectionState from './SectionState.jsx';
import SourceLayers from './SourceLayers.jsx';

// Which kinds of source the evidence in force comes from, counted from GET evidence/claim/get_all/.
export default function CompanySourcesCard() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadClaims);
  if (!id) return null;
  const rows = data ? coverage(data) : [];
  const pages = data ? pagesUsed(data) : [];
  const covered = rows.filter((row) => row.entries > 0).length;
  return (
    <div className="card p-3 h-100" id="companySources">
      <div className="panel-title">Research source coverage</div>
      <SectionState data={data} error={error} retry={retry} loading="Loading sources…" />
      {data && (
        <>
          <p className="text-secondary small mb-2" id="sourcesSummary">{covered} of {rows.length} source types have evidence for this company. Replaced values and restricted sources are not counted.</p>
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0 sources-table">
              <thead><tr><th>Source type</th><th className="text-end">Entries</th><th className="text-end">Pages</th><th className="text-end">Fields</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.type} data-source-type={row.type} className={row.entries ? '' : 'text-secondary'}>
                    <td>{row.label}</td>
                    {row.entries ? <><td className="text-end">{row.entries}</td><td className="text-end">{row.pages}</td><td className="text-end">{row.fields}</td></> : <td className="text-end" colSpan={3}>None</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages.length > 0 && (
            <details className="mt-2 small" id="sourcePages">
              <summary>{pages.length} web page{pages.length === 1 ? '' : 's'} used</summary>
              <ul className="mb-0 mt-1 ps-3">
                {pages.map((page) => {
                  const href = safeUrl(page.url);
                  const name = page.title || page.publisher || page.url;
                  return <li key={page.url} style={{ overflowWrap: 'anywhere' }}>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{name}</a> : name} <span className="text-secondary">({page.publisher ? `${page.publisher}, ` : ''}{page.entries} entr{page.entries === 1 ? 'y' : 'ies'})</span></li>;
                })}
              </ul>
            </details>
          )}
        </>
      )}
      <SourceLayers />
    </div>
  );
}
