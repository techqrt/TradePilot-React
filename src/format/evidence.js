// Display helpers for evidence claims (evidence/claim/get_all).
export const SOURCE_TYPE = {
  OFFICIAL_COMPANY: 'Company website', GOVERNMENT_REGISTRY: 'Government registry', REGISTRY_GLEIF: 'GLEIF registry',
  B2B_DIRECTORY: 'Business directory', BUSINESS_DOCUMENT: 'Business document', INDUSTRY_ASSOCIATION: 'Industry association',
  NEWS_PRESS: 'News and press', TRADE_FAIR: 'Trade fair', TRADE_IMPORT_DATA: 'Trade and import data', RETAILER_WEBSITE: 'Retailer website',
  PROFESSIONAL_NETWORK: 'Professional network', SOCIAL_CONTENT: 'Social media', JOB_LISTING: 'Job listing', ENRICHMENT_APOLLO: 'Apollo enrichment',
  INTERNAL_CRM: 'Internal CRM', USER_ENTRY: 'Typed in by a user',
};

export const isReplaced = (claim) => claim.supersededById !== null && claim.supersededById !== undefined;

export const CONFLICT_STATUS = { OPEN: 'Open', RESOLVED: 'Resolved', ACCEPTED_AS_UNRESOLVED: 'Left unresolved' };

// Per source type, over the claims in force: how many entries, from how many different pages, about how many fields. Every type the
// server knows has a row, so a layer with nothing is visible; a type this screen does not know is counted as "Unknown".
export function coverage(claims) {
  const rows = new Map([...Object.keys(SOURCE_TYPE), 'UNKNOWN'].map((type) => [type, { type, entries: 0, pages: new Set(), fields: new Set() }]));
  claims.filter((claim) => !isReplaced(claim)).forEach((claim) => {
    const row = rows.get(Object.hasOwn(SOURCE_TYPE, claim.sourceType) ? claim.sourceType : 'UNKNOWN');
    row.entries += 1;
    if (claim.sourceUrl) row.pages.add(claim.sourceUrl);
    row.fields.add(claim.fieldKey);
  });
  return [...rows.values()]
    .filter((row) => row.type !== 'UNKNOWN' || row.entries > 0)
    .map((row) => ({ type: row.type, label: SOURCE_TYPE[row.type] || 'Unknown', entries: row.entries, pages: row.pages.size, fields: row.fields.size }))
    .sort((a, b) => b.entries - a.entries);
}

// The different web pages the claims in force were read from, most used first.
export function pagesUsed(claims) {
  const pages = new Map();
  claims.filter((claim) => !isReplaced(claim) && claim.sourceUrl).forEach((claim) => {
    const page = pages.get(claim.sourceUrl) || { url: claim.sourceUrl, title: claim.sourceTitle, publisher: claim.sourcePublisher, entries: 0 };
    page.entries += 1;
    pages.set(claim.sourceUrl, page);
  });
  return [...pages.values()].sort((a, b) => b.entries - a.entries);
}
