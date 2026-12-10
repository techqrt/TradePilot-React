import { UNKNOWN } from '../format/company.js';
import { valueText, weightText } from '../format/score.js';

// One scored dimension: its value (or why there is none), its weight and the reason, used by the current score and the score history.
// A dimension with no value means "not enough data" in a server score but "left out" in a score entered by a person (`manual`).
export function Dimension({ component, manual = false }) {
  const claims = component.evidenceClaimIds?.length || 0;
  const why = component.value === null ? component.insufficientDataReason : component.rationale;
  return (
    <li className="score-row" data-dimension={component.dimension}>
      <div className="d-flex justify-content-between align-items-baseline gap-2">
        <span className="score-name">{component.label}</span>
        <span className={component.value === null ? 'score-value score-none' : 'score-value'}>{valueText(component.value, manual ? 'Not scored' : 'Not enough data')}</span>
      </div>
      <small>{weightText(component.weightUsed)}{claims > 0 && ` · ${claims} evidence ${claims === 1 ? 'entry' : 'entries'}`}</small>
      <details>
        <summary>Why</summary>
        <div className="score-why">{why || UNKNOWN}</div>
      </details>
    </li>
  );
}
