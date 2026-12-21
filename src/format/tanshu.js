import { UNKNOWN } from './company.js';

export const LIST_MAX = 50;
export const ITEM_MAX = 255;

// One item per line, the way a person types a list. Blank lines and repeats go (the server does the same).
export const linesOf = (text) => [...new Set(String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
export const listText = (list) => (Array.isArray(list) ? list.join('\n') : '');
export const sameList = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);

export function listProblem(text, label) {
  const items = linesOf(text);
  if (items.length > LIST_MAX) return `${label}: at most ${LIST_MAX} items.`;
  if (items.some((item) => [...item].length > ITEM_MAX)) return `${label}: each item can have at most ${ITEM_MAX} characters.`;
  return '';
}

// ---- profile ----
export const PROFILE_TEXT = { companyName: 'company_name', website: 'website', overview: 'overview', salesStrengths: 'sales_strengths', sourcingStrengths: 'sourcing_strengths' };
export const PROFILE_LISTS = { targetCustomerTypes: 'target_customer_types', targetMarkets: 'target_markets' };
export const PROFILE_MAX = { companyName: 255, website: 200, overview: 5000, salesStrengths: 5000, sourcingStrengths: 5000 };

export const profileForm = (profile) => ({
  companyName: profile.companyName || '', website: profile.website || '', overview: profile.overview || '',
  salesStrengths: profile.salesStrengths || '', sourcingStrengths: profile.sourcingStrengths || '',
  targetCustomerTypes: listText(profile.targetCustomerTypes), targetMarkets: listText(profile.targetMarkets),
});

// Only what changed, in the server's names; nothing = nothing to send.
export function profileChanges(values, profile) {
  const body = {};
  Object.entries(PROFILE_TEXT).forEach(([field, key]) => {
    const now = values[field].trim();
    if (now !== (profile[field] || '')) body[key] = now;
  });
  Object.entries(PROFILE_LISTS).forEach(([field, key]) => {
    const now = linesOf(values[field]);
    if (!sameList(now, profile[field] || [])) body[key] = now;
  });
  return body;
}

export function profileProblems(values) {
  const problems = {};
  Object.entries(PROFILE_MAX).forEach(([field, max]) => { if ([...values[field]].length > max) problems[field] = `Use at most ${max.toLocaleString()} characters.`; });
  if (values.website.trim() && !/^https?:\/\/\S+$/i.test(values.website.trim())) problems.website = 'Enter a web address starting with http:// or https://.';
  Object.keys(PROFILE_LISTS).forEach((field) => { const message = listProblem(values[field], 'This list'); if (message) problems[field] = message; });
  return problems;
}

// ---- capabilities ----
export const CAPABILITY_LISTS = { materials: 'materials', targetMarkets: 'target_markets', certifications: 'certifications' };
export const CAPABILITY_INTS = { moqMin: 'moq_min', moqMax: 'moq_max', leadTimeDays: 'lead_time_days' };
export const CAPABILITY_PRICES = { priceMin: 'price_min', priceMax: 'price_max' };
export const CAPABILITY_TEXT = { category: 'category', productName: 'product_name', description: 'description', differentiators: 'differentiators' };
export const CAPABILITY_SERVER_FIELDS = { category: 'category', product_name: 'productName', description: 'description', differentiators: 'differentiators', materials: 'materials', target_markets: 'targetMarkets', certifications: 'certifications', moq_min: 'moqMin', moq_max: 'moqMax', price_min: 'priceMin', price_max: 'priceMax', price_currency: 'priceCurrency', lead_time_days: 'leadTimeDays' };

// Product specifications: seven fixed lists the server keeps in one object (`specifications`). The form holds each as a `spec_<key>` text box.
export const SPEC_LABELS = { colors: 'Colors', sizes: 'Sizes', shapes: 'Shapes', features: 'Features', construction: 'Construction', filling: 'Filling', finishes: 'Finishes' };
export const SPEC_KEYS = Object.keys(SPEC_LABELS);
const specField = (key) => `spec_${key}`;
export const specFormFields = Object.fromEntries(SPEC_KEYS.map((key) => [specField(key), '']));
const specsOf = (values) => Object.fromEntries(SPEC_KEYS.map((key) => [key, linesOf(values[specField(key)])]).filter(([, items]) => items.length));
const sameSpecs = (a, b) => { const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every((key) => b[key] && sameList(a[key], b[key])); };
export const specLines = (c) => SPEC_KEYS.filter((key) => Array.isArray(c.specifications?.[key]) && c.specifications[key].length).map((key) => `${SPEC_LABELS[key]}: ${c.specifications[key].join(', ')}`);

const num = (value) => (value === null || value === undefined ? '' : String(value));
export const emptyCapability = { category: '', productName: '', description: '', differentiators: '', materials: '', targetMarkets: '', certifications: '', moqMin: '', moqMax: '', priceMin: '', priceMax: '', priceCurrency: '', leadTimeDays: '', ...specFormFields };
export const capabilityForm = (c) => ({
  category: c.category || '', productName: c.productName || '', description: c.description || '', differentiators: c.differentiators || '',
  materials: listText(c.materials), targetMarkets: listText(c.targetMarkets), certifications: listText(c.certifications),
  moqMin: num(c.moqMin), moqMax: num(c.moqMax), priceMin: num(c.priceMin), priceMax: num(c.priceMax), priceCurrency: c.priceCurrency || '', leadTimeDays: num(c.leadTimeDays),
  ...Object.fromEntries(SPEC_KEYS.map((key) => [specField(key), listText(c.specifications?.[key])])),
});

const INT = /^\d{1,9}$/;
const PRICE = /^\d{1,12}(\.\d{1,2})?$/;
export function capabilityProblems(values) {
  const problems = {};
  if (!values.category.trim()) problems.category = 'This field is required.';
  if (!values.productName.trim()) problems.productName = 'This field is required.';
  ['category', 'productName'].forEach((field) => { if ([...values[field]].length > 255) problems[field] = 'Use at most 255 characters.'; });
  Object.keys(CAPABILITY_LISTS).forEach((field) => { const message = listProblem(values[field], 'This list'); if (message) problems[field] = message; });
  SPEC_KEYS.forEach((key) => { const message = listProblem(values[specField(key)], 'This list'); if (message) problems[specField(key)] = message; });
  Object.keys(CAPABILITY_INTS).forEach((field) => { if (values[field].trim() && !INT.test(values[field].trim())) problems[field] = 'Enter a whole number, 0 or more.'; });
  Object.keys(CAPABILITY_PRICES).forEach((field) => { if (values[field].trim() && !PRICE.test(values[field].trim())) problems[field] = 'Enter an amount with at most 2 decimals, 0 or more.'; });
  const currency = values.priceCurrency.trim();
  if (currency && !/^[A-Za-z]{3}$/.test(currency)) problems.priceCurrency = 'Use the three-letter currency code, for example USD.';
  if ((values.priceMin.trim() || values.priceMax.trim()) && !currency) problems.priceCurrency = problems.priceCurrency || 'A price needs a currency';
  const low = (a, b) => a.trim() && b.trim() && Number(a) > Number(b);
  if (!problems.moqMin && !problems.moqMax && low(values.moqMin, values.moqMax)) problems.moqMin = 'The lowest order quantity cannot be above the highest';
  if (!problems.priceMin && !problems.priceMax && low(values.priceMin, values.priceMax)) problems.priceMin = 'The lowest price cannot be above the highest';
  return problems;
}

// Create: only filled fields. Update: only changed fields, cleared ones as null (numbers, currency), [] (lists) or "" (text).
// `before` is capabilityForm(the saved capability), so both sides are form text.
export function capabilityBody(values, before) {
  const body = {};
  Object.entries(CAPABILITY_TEXT).forEach(([field, key]) => {
    const now = values[field].trim();
    if (before ? now !== before[field].trim() : now) body[key] = now;
  });
  Object.entries(CAPABILITY_LISTS).forEach(([field, key]) => {
    const now = linesOf(values[field]);
    if (before ? !sameList(now, linesOf(before[field])) : now.length) body[key] = now;
  });
  Object.entries(CAPABILITY_INTS).forEach(([field, key]) => {
    const now = values[field].trim();
    if (before ? now !== before[field].trim() : now) body[key] = now ? Number(now) : null;
  });
  Object.entries(CAPABILITY_PRICES).forEach(([field, key]) => {
    const now = values[field].trim();
    const same = before && (now === '' ? before[field].trim() === '' : before[field].trim() !== '' && Number(now) === Number(before[field]));
    if (before ? !same : now) body[key] = now || null;
  });
  // The server replaces the whole object: send it only when something changed ({} clears every list); leave it out to keep what is stored.
  const specs = specsOf(values);
  if (before ? !sameSpecs(specs, specsOf(before)) : Object.keys(specs).length) body.specifications = specs;
  const currency = values.priceCurrency.trim().toUpperCase();
  if (before ? currency !== before.priceCurrency.trim().toUpperCase() : currency) body.price_currency = currency || null;
  return body;
}

export const rangeLabel = (low, high, unit = '') => {
  const part = (value) => (Number.isFinite(value) ? value.toLocaleString() : null);
  const a = part(low); const b = part(high);
  if (a && b) return `${a} to ${b}${unit}`;
  if (a) return `from ${a}${unit}`;
  if (b) return `up to ${b}${unit}`;
  return UNKNOWN;
};
export const priceLabel = (c) => {
  if (!Number.isFinite(c.priceMin) && !Number.isFinite(c.priceMax)) return UNKNOWN;
  return `${rangeLabel(c.priceMin, c.priceMax)} ${c.priceCurrency || ''}`.trim();
};
