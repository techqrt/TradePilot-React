# API changes: entity resolution

For the frontend developer. This answers the "Entity resolution" screen in `backend-request.md`, except merging. It is not committed or deployed yet. Full field lists are in `docs/api-contract.md`.

All paths start with `/api/v1/companies/`.

## The list: `GET resolution/get_all/`

One row per active company: name, domain, country, sales owner, `identityConfidence`, `state`, `candidateCount`, the confirmed legal name and LEI, and for imported companies `importFileName` and `importRowNumber`.

| `state` | Meaning |
|---|---|
| `RESOLVED` | A legal entity is confirmed, or identity confidence is at the threshold (95) |
| `NEEDS_REVIEW` | There are candidates to look at |
| `NO_CANDIDATES` | Nothing found yet |

- Parameters: `state`, `country_code`, `owner_id`, `search_key` (name, domain, aliases), `sort_by` (`displayName` default, `createdAt`, `candidateCount`, `identityConfidence`; unknown values come last), `sort_order`, `page_num`, `limit`, `values`. `filter_key` is refused.
- `importFileName` is null unless you uploaded the file or are a manager or admin. The row number is always shown.

## The candidates: `GET legal_entity/get/?company_id=`

The existing response, with these fields added to each entity:

| Field | Meaning |
|---|---|
| `matchReasons` | `nameMatches`, `countryMatches`, `entityActive`, `registrationIssued`: true, false, or null when there is nothing to compare |
| `otherNames` | Other names in the registry record |
| `evidenceClaimIds` | Claims behind the link |
| `decidedById`, `decidedByName`, `decidedAt`, `decisionNote` | Who confirmed or rejected it |

There is no match percentage, and no "same website" reason: GLEIF records have no website. Show null as "not known", not as a mismatch.

## Actions

All are `PUT` with a JSON body, and answer with the same shape as `legal_entity/get/`. Allowed for the company's creator, its sales owner, a manager or an admin (403).

| Path | Body | Effect |
|---|---|---|
| `legal_entity/confirm/` | `company_id`, `legal_entity_id`, `note` (optional, 500) | This entity is the company. A previously confirmed one returns to `CANDIDATE`. Identity confidence rises to 95. 409 if already confirmed |
| `legal_entity/reject/` | the same | Not this company; it is not proposed again. Rejecting the confirmed one clears identity confidence. A rejected entity can still be confirmed later. 409 if already rejected |
| `legal_entity/lookup/` | `company_id` | Searches GLEIF now. Free, no AI, takes a few seconds |

`lookup` answers 409 when GLEIF is switched off or the name is too short, and 503 when GLEIF cannot be asked right now (offer "try again"). An empty list after a 200 means no entity has exactly that name; many companies have no LEI.

## Worth telling the user on screen

- Confirming does not fill the company profile. The next research run or lookup does.
- Values already taken from an entity stay in the profile after it is rejected or replaced.
- Suggestions already shown as "Resolve identity first" stay that way; new ones are no longer held back.

## Also new

| Path | Returns |
|---|---|
| `GET alias/get_all/?company_id=` | Other names. Filters: `aliasType`, `verificationStatus` |
| `GET relationship/get_all/?company_id=` | Parents, brands, retail partners and so on, with `direction` `OUTGOING` or `INCOMING`. Read `relationshipType` from the side of `companyId`. Filters: `relationshipType`, `channelScope`, `verificationStatus` |

Both are read-only. Registry parents are in `legal_entity/get/`.

## Not included

Merging duplicate companies (next part), adding a legal entity by hand, and confirming a company that GLEIF does not list.
