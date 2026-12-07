import { DIMENSIONS } from './score.js';

export const RATIONALE_MAX = 2000;
export const PRODUCT_MAX = 255;
export const PITCH_MAX = 2000;
const chars = (text) => [...text].length;

// A blank form: nothing is scored until the person turns a dimension on (no value is invented for them).
export const blankForm = () => ({
  dimensions: Object.fromEntries(DIMENSIONS.map(([key]) => [key, { on: false, value: 50, rationale: '' }])),
  product: '', action: '', pitch: '',
});

// What is wrong with the form, as { dimension: text, product, pitch } (empty = fine). The server re-checks everything.
export function problemsOf(form) {
  const problems = {};
  DIMENSIONS.forEach(([key, label]) => {
    const item = form.dimensions[key];
    if (!item.on) return;
    if (!item.rationale.trim()) problems[key] = `Explain the ${label.toLowerCase()} score in a few words.`;
    else if (chars(item.rationale.trim()) > RATIONALE_MAX) problems[key] = `Keep it to ${RATIONALE_MAX} characters.`;
  });
  if (chars(form.product.trim()) > PRODUCT_MAX) problems.product = `Keep it to ${PRODUCT_MAX} characters.`;
  if (chars(form.pitch.trim()) > PITCH_MAX) problems.pitch = `Keep it to ${PITCH_MAX} characters.`;
  return problems;
}

export const scoredCount = (form) => DIMENSIONS.filter(([key]) => form.dimensions[key].on).length;

// The request body: only the dimensions turned on, whole numbers, trimmed text, and the three recommendation fields only when filled.
export function bodyOf(companyId, form) {
  const body = {
    company_id: Number(companyId),
    components: DIMENSIONS.filter(([key]) => form.dimensions[key].on).map(([key]) => ({
      dimension: key, value: Math.round(Number(form.dimensions[key].value)), rationale: form.dimensions[key].rationale.trim(),
    })),
  };
  if (form.product.trim()) body.recommended_product = form.product.trim();
  if (form.action) body.recommended_next_action = form.action;
  if (form.pitch.trim()) body.pitch_angle = form.pitch.trim();
  return body;
}

// The server's message about `components` (too few dimensions, a repeat, a bad entry), as plain text.
export function componentsMessage(error) {
  const detail = error?.fieldErrors?.components;
  if (!detail) return '';
  return Array.isArray(detail) ? detail.join(' ') : typeof detail === 'string' ? detail : '';
}
