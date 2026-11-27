// Display helpers for research runs (research/run/*).
import { UNKNOWN } from './company.js';

export const RUN_STATUS = {
  PLANNED: 'Waiting to start', RUNNING: 'Running', STOPPED_THRESHOLDS_MET: 'Finished', STOPPED_BUDGET: 'Stopped: budget used up',
  STOPPED_NO_PROGRESS: 'Stopped: no further progress', FAILED: 'Failed', CANCELLED: 'Cancelled',
};
export const RUN_PILL = {
  PLANNED: 'pill-blue', RUNNING: 'pill-blue', STOPPED_THRESHOLDS_MET: 'pill-green', STOPPED_BUDGET: 'pill-yellow',
  STOPPED_NO_PROGRESS: 'pill-yellow', FAILED: 'pill-red', CANCELLED: 'pill-grey',
};
// Only these two are followed; anything else (also a status this screen does not know) is not polled.
export const isActive = (run) => run?.status === 'PLANNED' || run?.status === 'RUNNING';

export const REASON_MAX = 1000;

// STOPPED_THRESHOLDS_MET reads "Finished": the one real run had that status with the reason "all planned steps finished" and identity
// at 65%, so "goals met" would claim too much. The reason line says why it ended.
export const sentence = (value) => { const text = readable(value); return text.charAt(0).toUpperCase() + text.slice(1); };

export const count = (number, word, plural = `${word}s`) => `${Number.isInteger(number) ? number : UNKNOWN} ${number === 1 ? word : plural}`;

// The server's step, status and failure codes are not listed anywhere, so a code is made readable and any other text is kept.
export function readable(value) {
  if (value === null || value === undefined || value === '') return UNKNOWN;
  const text = String(value);
  if (!/^[A-Z][A-Z0-9_]*$/.test(text)) return text;
  const words = text.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const used = (count, max) => (Number.isInteger(count) ? `${count}${Number.isInteger(max) ? ` of ${max}` : ''}` : UNKNOWN);
