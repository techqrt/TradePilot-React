# API changes: pipeline

For the frontend developer. This answers "Prospects and pipeline" in `backend-request.md`. It is not committed or deployed yet. Full field lists are in `docs/api-contract.md`.

## New endpoints (GET, any signed-in user)

### `companies/pipeline/get_all/`

One row per active company: company and owner, contact count, `stage`, `opportunityValue`, `probability`, `weightedValue`, `currency`, `expectedOrderDate`, `poStatus`, `customerStatus`, main product category and business model (each with its verification status), `latestScore`, `priorityTier`, `scoredAt`, `scoreConfigVersion`.

| Parameter | Meaning |
|---|---|
| `stage` | One of the seven stages, `NONE` (no stage) or `UNRECOGNISED` (an old value outside the list) |
| `owner_id`, `country_code` | Combine with each other and with `stage` |
| `search_key` | Name, domain or alias |
| `sort_by` | `displayName` (default), `opportunityValue`, `probability`, `expectedOrderDate`, `latestScore`. Unknown values come last in both directions |
| `sort_order`, `page_num`, `limit`, `values`, `from_date`, `to_date` | As on other lists |

`filter_key` is refused here; use the parameters above.

### `companies/pipeline/summary/get/`

`currency`, `totalCompanies`, `stages` (all seven, in order), `noStage` and `unrecognised`. Each group has `count`, `countWithValue`, `totalValue` and `weightedValue`. Parameters: `search_key`, `owner_id`, `country_code`.

## Rules for display

- Stages: Research, Contacted, Qualified, Quotation, Negotiation, Won, Lost.
- Null means unknown. Do not show it as 0.
- There is one opportunity per company.
- All amounts are in one currency (`currency`, USD unless the server setting says otherwise).
- `stageRecognised: false` marks a stage saved before these rules. Old values are shown as saved; values that break the rules are left out of `weightedValue` and the totals.

## Saving: now stricter

Saving stays on `PUT profile/field/update/`. These now answer 400, with the reason under the field key:

| `field_key` | Allowed |
|---|---|
| `internal.opportunity_stage` | One of the seven stages (any capitalisation; stored as listed above) |
| `internal.opportunity_probability` | 0 to 100 |
| `internal.opportunity_value`, `internal.first_order_value` | 0 or more, below 1,000,000,000,000, at most 2 decimals |

Make the stage input a dropdown with the seven values.

## Not included

Several opportunities per company, HS code and lead source fields, and dashboard trade figures.
