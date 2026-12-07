# API changes: manual scoring and the scoring queue

For the frontend developer. This answers "Scoring" in `backend-request.md`. It is not committed or deployed yet. Full field lists are in `docs/api-contract.md`.

## Which score is current

The latest manual score. If nobody has scored the company by hand, the latest system score. A new research run adds a system score but does not replace a manual one. A newer manual score replaces an older one. Scores cannot be edited or deleted, and there is no way back from a manual score to showing the system score as current.

## New: `POST scoring/score/create_manual/`

Send JSON.

```json
{
  "company_id": 12,
  "components": [
    {"dimension": "COMPANY_FIT", "value": 82, "rationale": "Matches our target customers"}
  ],
  "recommended_product": "Cushion covers",
  "recommended_next_action": "SEND_SAMPLE",
  "pitch_angle": "Lead with the linen range"
}
```

- Each entry needs `dimension`, `value` (0 to 100) and `rationale` (up to 2000 characters). Send each dimension once and leave unscored ones out.
- The backend calculates the overall score and tier from the active scoring config. Do not send them.
- With too few dimensions it answers 400, and the message under `components` says how many are needed. In the current local config that is 6, and Data / Evidence Confidence does not count towards it (weight 0).
- `recommended_next_action`: `EMAIL`, `CALL`, `SEND_SAMPLE`, `SEND_CATALOGUE`, `MEETING`, `RESEARCH_GAP`, `FOLLOW_UP`. It is only recorded; no follow-up is created.
- The three recommendation fields are optional.
- Allowed for the company's creator, its sales owner, a manager or an admin (403). 409 when no scoring config is active.
- Answers 201 with the same shape as `score/get/`.

## New: `GET scoring/queue/get_all/`

One row per active company: company, country, owner, product category, `state` (`SCORED` or `PENDING`), `currentScore`, `currentScoreType` (`MANUAL` or `SYSTEM`), `systemScore` beside it, tier, date, scorer and the three recommendation fields.

| Parameter | Meaning |
|---|---|
| `state` | `SCORED` or `PENDING` |
| `category` | Product category containing this text |
| `country_code`, `owner_id`, `search_key` | As on the pipeline list |
| `sort_by` | `displayName` (default), `currentScore`, `scoredAt`. Unknown values come last |
| `sort_order`, `page_num`, `limit`, `values` | As on other lists |

`filter_key` is refused here. A company is pending when its current score has no overall number, including when it has never been scored.

**CSV export:** build it from this list, reading every page (`limit` up to 100).

## New: `GET scoring/queue/summary/get/`

`records`, `scored`, `pending`, `averageScore` (null when nothing is scored). Parameters: `search_key`, `category`, `country_code`, `owner_id`.

## Changed responses

| Where | Change |
|---|---|
| `scoring/score/get/`, `get_all/` | Adds `scoredByName`, `recommendedProduct`, `recommendedNextAction`, `pitchAngle` |
| `companies/pipeline/get_all/` | `latestScore`, `priorityTier` and `scoredAt` now describe the current score. Adds `latestScoreType`, `systemScore` |
| `research/brief/get/` | `score` now describes the current score. Adds `scoredByType`, `systemScore` |

`score/get_all/?company_id=&limit=1` still returns the newest score of either type, which may not be the current one. Use the queue, pipeline or brief for the current score.

## Not included

Importing a file into the queue.
