// Display helpers for the commercial-fit score (scoring/fit/*).
export const FIT_CRITERIA = {
  MARKET: 'Market (country)', CATEGORY: 'Product category', CUSTOMER_TYPE: 'Customer type', SIZE: 'Company size', PRICE: 'Price position',
};
export const FIT_ORDER = ['MARKET', 'CATEGORY', 'CUSTOMER_TYPE', 'SIZE', 'PRICE'];

// 100 matches, 0 does not, null is not known. Never shown as 0.
export const fitValueLabel = (value) => (value === 100 ? 'Matches' : value === 0 ? 'Does not match' : value === null || value === undefined ? 'Not known' : `${value}`);

export const fitCriterionLabel = (key) => (Object.hasOwn(FIT_CRITERIA, key) ? FIT_CRITERIA[key] : String(key).replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()));

// The five criteria in a steady order, any unexpected one last.
export const orderFit = (components) => [...(components || [])].sort((a, b) => {
  const rank = (c) => { const i = FIT_ORDER.indexOf(c.criterion); return i === -1 ? FIT_ORDER.length : i; };
  return rank(a) - rank(b);
});

export const percentText = (value) => (Number.isFinite(Number(value)) && value !== null ? `${Number(value)}%` : 'Unknown');
