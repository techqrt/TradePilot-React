// "Do not overwrite someone else's change" (optional expected_updated_at on company/update, contact/update, note/update, action/update and
// action/update_status; docs/frontend-changes-l3.md). The record's updatedAt goes back EXACTLY as the server sent it: parsing it into a Date drops
// the microseconds and every save would be refused (a value cut to milliseconds is a 409, checked 2026-12-09). Without the field nothing changes.
// A different updatedAt answers 409 "This record was changed since you loaded it. Reload it and try again" and nothing is saved; text that is not a
// time is a 400, a time without a zone is a 400, null is a 400.
export const STALE_TEXT = /changed since you loaded it/i;

// A 409 for this reason, not for another one (a duplicate email is also a 409).
export const isStale = (error) => error?.status === 409 && STALE_TEXT.test([error.message, ...(error.errors || [])].join(' '));

// The body with the record's updatedAt added, unchanged. A record without one (or a non-text value) is sent without it, as before.
export const withExpected = (body, record) => (typeof record?.updatedAt === 'string' && record.updatedAt ? { ...body, expected_updated_at: record.updatedAt } : body);
