// Display helpers for the company's opportunity brief (research/brief/get).
export const OPPORTUNITY_KIND = { TOP_OPPORTUNITY: 'Top opportunity', WHITE_SPACE: 'White space' };

// The brief's facts carry no data type; only the country needs one to be shown properly.
export const factField = (fact) => (fact.fieldKey === 'company.country' ? { ...fact, dataType: 'COUNTRY' } : fact);

// null = the server sent something else than a list, which is "Unknown" and never "none".
export const listOf = (value) => (Array.isArray(value) ? value : null);

export const openCount = (value, one, many) => (Number.isInteger(value) && value >= 0 ? `${value} ${value === 1 ? one : many}` : `Unknown number of ${many}`);
