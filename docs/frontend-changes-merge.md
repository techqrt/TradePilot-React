# API changes: merging duplicate companies

For the frontend developer. This finishes the "Entity resolution" screen in `backend-request.md`. It is not committed or deployed yet. Full field lists are in `docs/api-contract.md`.

Both routes are for managers and admins only (403 for anyone else). Show the buttons only to those roles.

## Preview: `GET companies/company/merge_preview/?survivor_id=&duplicate_id=`

Changes nothing. Use it to fill a confirmation dialog.

| Field | Meaning |
|---|---|
| `survivorName`, `duplicateName` | The company that stays and the one that is hidden |
| `contactsMoving`, `contactsStayingBehind` | Contacts that move, and contacts that stay because the survivor already has that email |
| `doNotContactCarried` | "Do not contact" flags copied onto the survivor's contact for the same person |
| `notesMoving`, `notesStayingBehind` | Notes tied to evidence stay behind, with their whole reply thread |
| `followUpsMoving` | All follow-ups move |
| `nameBecomesAlias` | The other name is saved on the survivor as an alias |
| `blockers` | A list of reasons it can't go ahead right now. Today: a research run is in progress. Disable the confirm button when it is not empty |

## Merge: `PUT companies/company/merge/`

Body: `survivor_id`, `duplicate_id`. Answers 200 with the same shape as the preview, now describing what moved.

- 409 for: the same company twice, a company already merged, or a research run in progress for either (cancel it first). 404 for a missing or deleted company.
- The survivor's own values are never changed.
- Everything resting on evidence (profile values, claims, scores, research runs, gaps) stays with the hidden company and is no longer shown.
- The hidden company answers 404 everywhere afterwards and cannot be restored. **There is no undo: say so in the dialog.**
- Other companies' relationship rows that point at the hidden company stay as they were and no longer appear in lists.

## Not included

Undo, choosing field values from the duplicate, and merging more than two companies at once (merge them one after another).
