import { api } from './client.js';

// GET notes-actions/engagement/get/?company_id=<n> -> { companyId, companyName, fields: { <name>: { fieldKey, value, sourceActionIds,
//   sourceNoteIds } } } with 20 fields. Worked out from the company's follow-ups and notes on every read; never stored, cannot be written,
//   and profile/get shows the same dictionary fields as empty.
//
// How the values behave (observed): outreach is a DONE follow-up with a channel; response, sentiment and the channel statuses are outcome
// codes of the latest one that has a response (NOT_APPLICABLE is skipped); a meeting that is open or in progress wins over a finished one;
// the next follow-up is the earliest due open or in-progress one (a past date included, drafts not); requirement, objection and sample
// feedback are the latest note (or reply) of that type; quotationValue is { amount: "125000.50", currency: "EUR" } from the latest sent
// quotation that has one. With nothing recorded: attempts 0, the three yes/no values false, the rest null.
// company_id must be a positive integer (400); a missing or deactivated company is a 404; every role reads.
export async function fetchEngagement(companyId, { signal } = {}) {
  const { data } = await api.get('notes-actions/engagement/get/', { params: { company_id: companyId }, signal });
  return data;
}
