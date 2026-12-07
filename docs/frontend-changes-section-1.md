# API changes: bugs and safety fixes

For the frontend developer. These answer section 1 of `backend-request.md`. They are not committed or deployed yet. The endpoint details are in `docs/api-contract.md`.

## Requests that used to succeed and are now refused

| Change | Answer | What to do |
|---|---|---|
| POST and PUT read **only the body**; GET and DELETE read **only the address** | 400 when the value is in the wrong place | Check every write sends a JSON or form body, and every delete puts its id in the address |
| Names and titles must be text (`display_name`, `full_name`, follow-up `title`) | 400 | Send strings |
| `do_not_contact` must be `true` or `false` | 400 | Do not send `"yes"`, `1` or `"on"` |
| `due_at` and `completed_at` need a time zone, on create, update, status change and suggestion accept | 400 | Send `2027-01-31T10:00:00Z` or an offset such as `+05:30`. A `datetime-local` input has no zone |
| An empty `company_id` on any list | 400 | Leave the parameter out to list every company. Other blank filters still mean "not sent" |
| Planning a follow-up for a do-not-contact contact (create, schedule, start, reschedule, reassign, accept a suggestion about them) | 409 with a message | Show the message. Logging past activity, cancelling and finishing still work |
| Deleting a contact with open or in-progress follow-ups | 409 | Finish, cancel or reassign them first |

## Changed behaviour

- **Registration** stores every account as `SALES`. The requested role is only logged; the ADMIN chooses the role when activating.
- **A new or edited contact** whose email belongs to a deleted do-not-contact person of the same company is flagged do-not-contact, even if the request says otherwise.
- **Company delete** now returns `data`: `hiddenContacts`, `hiddenDoNotContact`, `hiddenFollowUps`.
- **New:** `PUT companies/company/restore/` with `company_id` (MANAGER or ADMIN). 404 for an unknown id, 409 if it is not deleted or was merged.
- **Deciding a conflict** dismisses its waiting suggestion.
- **Research run list** now applies `search_key` (company name), `from_date` and `to_date`.

## Fixed errors

- A bad `filter_value` answers 400 on every list instead of 500.
- Removing the due time from an in-progress follow-up works. Before, it saved and then reported an error.

## Answers to your questions

- `STOPPED_THRESHOLDS_MET` means every planned step finished, whatever the identity confidence.
- `groundedQueriesUsed` counts calls that were allowed to search. `cost.searches` counts searches that actually ran, which are the paid ones.
- An accepted suggestion is recorded as created by you, and assigned to nobody unless `assigned_to_id` is sent.

## Unchanged

Follow-ups already open for do-not-contact people, and old stale suggestions, stay as they are.
