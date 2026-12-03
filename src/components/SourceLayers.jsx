import { loadCoverage } from '../api/research.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { listOf } from '../format/brief.js';
import { UNKNOWN, dateLabel } from '../format/company.js';
import { GAP_REASONS } from '../format/profile.js';
import { pick } from '../format/action.js';
import SectionState from './SectionState.jsx';

const number = (value) => (Number.isInteger(value) && value >= 0 ? value : null);

function Part({ id, title, items, empty, children }) {
  return (
    <div className="brief-part" id={id}>
      <div className="brief-heading">{title}</div>
      {items === null && <p className="brief-item mb-0">{UNKNOWN}</p>}
      {items?.length === 0 && <p className="brief-item brief-none mb-0">{empty}</p>}
      {items?.length > 0 && <ul className="list-unstyled mb-0">{items.map(children)}</ul>}
    </div>
  );
}

function Layer({ layer }) {
  const entries = number(layer.claimCount);
  const found = layer.status === 'FOUND' && entries > 0;
  let state = UNKNOWN;
  if (found) state = `${entries} ${entries === 1 ? 'entry' : 'entries'}, latest ${dateLabel(layer.latestEvidenceAt)}`;
  else if (layer.status === 'NOT_FOUND') state = 'None stored';
  return (
    <li className={`brief-item d-flex justify-content-between gap-2${found ? '' : ' brief-none'}`} data-layer={layer.layer}>
      <span>{layer.layer || UNKNOWN}</span><span className="text-end">{state}</span>
    </li>
  );
}

// How well the sources cover the company (GET research/coverage/get/): by source layer, the fields that rest on too few kinds of
// source, and what the research could not find.
export default function SourceLayers() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadCoverage);
  const layers = data ? listOf(data.layers) : null;
  const fields = data ? number(data.fieldsWithEvidence) : null;
  const found = data ? number(data.layersFound) : null;
  const total = data ? number(data.layersTotal) : null;
  return (
    <div className="mt-2" id="sourceCoverage">
      <SectionState data={data} error={error} retry={retry} loading="Loading source coverage…" />
      {data && (
        <>
          <details className="brief-part" id="sourceLayers">
            <summary className="brief-item">{found === null || total === null ? 'Source layers: unknown' : `${found} of ${total} source layers have evidence`}</summary>
            <div className="brief-note">“None stored” means nothing is saved, not that the source was checked and found empty.</div>
            {layers === null ? <p className="brief-item mb-0">{UNKNOWN}</p> : <ul className="list-unstyled mb-0">{layers.map((layer, index) => <Layer key={layer.layer || index} layer={layer} />)}</ul>}
          </details>
          <Part
            id="sourceShort" title="Fields with too few kinds of source" items={listOf(data.fieldsBelowMinimumCategories)}
            empty={fields === 0 ? 'No field has evidence yet.' : 'No field with evidence is short of sources.'}
          >
            {(field) => (
              <li className="brief-item" key={field.fieldKey} data-short-field={field.fieldKey}>
                <b>{field.label || UNKNOWN}</b>: {number(field.categoriesFound) ?? UNKNOWN} of {number(field.categoriesNeeded) ?? UNKNOWN} needed
              </li>
            )}
          </Part>
          <div className="brief-note" id="sourceFieldCount">{fields === null ? 'Number of fields with evidence unknown.' : `${fields} ${fields === 1 ? 'field has' : 'fields have'} evidence.`}</div>
          <Part id="sourceGaps" title="Open research gaps by reason" items={listOf(data.openGapsByReason)} empty="No open research gap.">
            {(gap) => (
              <li className="brief-item d-flex justify-content-between gap-2" key={gap.reason} data-gap-reason={gap.reason}>
                <span>{pick(GAP_REASONS, gap.reason)}</span><span>{number(gap.count) ?? UNKNOWN}</span>
              </li>
            )}
          </Part>
        </>
      )}
    </div>
  );
}
