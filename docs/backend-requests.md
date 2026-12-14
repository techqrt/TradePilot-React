# TradePilot: backend work needed by the frontend

Date: 2026-12-03. Written against the running schema (57 paths) and a read of the backend repo (last commit `82882fd`, plus uncommitted work).

## Where the frontend stands

16 of 40 screens are connected. 24 still show demo data: 3 are duplicates of connected screens, and the other 21 are covered below. Request names in this note are **suggestions**; keep your own conventions (`{status, message, data}`, snake_case requests, camelCase responses, `page_num` and `limit`, soft deletes, role checks, unknown values as `null` and never `0`).

## Summary, in suggested order

| # | Work | Screens it unblocks | Size |
|---|---|---|---|
| 1 | Fix the server errors and safety issues (last section) | existing screens | small |
| 2 | One list of companies with their sales fields and latest score | `prospects`, `prospect-new`, `add-prospect`, `pipeline`, `add-deal`, `opportunity-new` | small to medium |
| 3 | Tanshu capability endpoints | `tanshu-setup`; also lets research produce product recommendations | medium |
| 4 | Manual scoring and a per-company scoring queue | `opportunity-scoring`, `opportunity-score-detail` | medium |
| 5 | CSV/XLSX import | `import-data`, the upload on `opportunity-scoring` | large |
| 6 | Entity resolution | `entity-resolution` | large |
| 7 | Research criteria and source settings | `research-criteria`, `source-enrichment`, `sources` | medium to large |
| 8 | Discovery, saved searches, trade search | `discover`, `search-results`, `saved-searches`, `trade`, `trade-search`, `trade-results` | large, needs a data provider first |
| 9 | Dashboard figures | sample panels on `dashboard` | depends on 2 and 8 |
| 10 | A command that fills a local or test database with sample data | testing every item above | small, grows with each item |
| 11 | Details missing on screens that already work | connected screens | mixed |

`workflow` is a guide page and needs nothing from the backend. Its progress counts could come later.

## 2. Prospects and pipeline

I understand the design: a prospect is a company, and pipeline values are sales-owned profile fields. No new tables are asked for. The gap is that the company list returns none of those values, so a table or board would need one `profile/get` call per company.

**Needed**
- Companies list that also returns, per company: `internal.opportunity_stage`, `opportunity_value`, `opportunity_probability`, `expected_order_date`, `po_status`, `customer_status`, country, owner, primary product category, business model, and the latest score and tier.
- Filtering by stage, owner and country; sorting by value, score and expected date; paging.
- Totals per stage (count and value) for the board.

**Needed to make it reliable**
- A fixed list of stages. All sales fields are free text or plain numbers today. The demo uses Research, Contacted, Qualified, Quotation, Negotiation, Won.
- A currency for money fields, and range checks (probability 0 to 100, no negative amounts).

**Decision for the business:** the demo allows several opportunities per company, each with a name and a primary contact. One set of profile fields per company cannot hold that. If it is required, it needs its own table.

## 3. Tanshu setup

The `TanshuCapability` model exists, is editable only in the admin site, and has no rows in the local database. With nothing to compare against, research produces no product recommendations.

**Needed**
- `tanshu/capability/get_all|get|create|update|delete` over the existing fields (category, product, description, materials, MOQ and price ranges, currency, target markets, certifications, differentiators, lead time).
- A single company-knowledge record for what the screen also asks: company name, website, overview, target customer types, target markets, sales and sourcing strengths. No model covers this as far as I found.
- Draft and saved states, if the "Save draft" button is to stay.

## 4. Scoring

Reading and creating scores works and is connected on the company page. `score/get_all` without `company_id` returns history for all companies.

**Needed**
- A queue: one row per company with its latest score or "pending", with search, a scored/pending filter, country and product category, paging, and totals (records, scored, pending, average).
- Saving a manual score: 0 to 100 and a rationale for each of the 11 dimensions, recommended product or category, recommended next action. Please keep manual and system scores distinguishable (`scoredByType`).
- CSV export of the queue (or confirm the frontend should build it from the list).

**Decisions for the business**
- Real weights, tier cut-offs and the minimum number of known dimensions.
- Whether a score should measure commercial fit. Today it measures how completely and reliably a company is known.
- Whether a person's score overrides the system score. Since `82882fd`, every finished research run stores a new system score.

## 5. Import

`ImportBatch` and `IntakeRecord` exist with no endpoints. The screen has four steps: upload, map fields, validate, import. Limit shown: 25 MB, CSV or XLSX, first row is column names.

**Needed:** upload; list of detected columns; save the mapping; validation results per row (including likely duplicates); run the import; batch status and errors. Each row becomes its own company, as the design states. The screen also lists contacts, trade activity and pipeline opportunities: please say which are in scope.

## 6. Entity resolution

**Needed**
- A list of imported or unresolved names with candidate legal entity, trading name, domain, match confidence and the evidence for it.
- Confirm or reject a candidate (a person's decision, with who and when).
- Merge two companies (`merged_into` exists), saying what happens to contacts, follow-ups, notes and evidence.
- Read access to aliases, legal entities and company relationships, which are visible only in the admin site.

## 7. Research criteria and sources

`run/create` takes only a company and an optional identity override reason.

**Needed**
- Criteria that can be saved and attached to a run: selected questions, depth (standard, comprehensive, deep dive), evidence threshold (any source, prefer corroborated, two independent sources) and recency (90 days, 12 months, 24 months).
- Source choice per run, honoured by the pipeline.
- A read-only list of sources with real status (enabled, access verified, rate limit, terms link) from `ProviderConfig`. Never return keys. Enable and disable for ADMIN only, if wanted.

## 8. Discovery, saved searches and trade

Nothing exists for these. Please settle the data source first: the demo shows shipment rows per importer and supplier, while the `sources` screen describes UN Comtrade as country-level statistics. Shipment-level data would need a provider you have confirmed access to and may legally use.

**Needed once decided:** buyer search (text, product, HS code, market, source) running in the background with progress; results with company, country, shipments, last activity, fit or intent, contact count; add selected results as companies without creating duplicates; saved searches with schedule, last run, new-match count, run again and duplicate; trade records per company. Every figure should carry its source and date.

## 9. Dashboard

Real already: company, contact, follow-up and waiting-suggestion counts, and newest companies. Still sample: high-intent buyers, trade records, pipeline value, month-on-month changes, prospects by source, priority accounts, decision maker and trade signal per prospect. Pipeline value and priority accounts can follow item 2. The rest depends on item 8.

## 10. Sample data

"Demo data" means the made-up values typed into the frontend pages. All of it is listed below, so you do not need the app to recreate it. Once a screen is connected, the typed values are removed and it shows only what the database holds.

### 10.1 The seed command

A management command (for example `seed_demo_data`) that:
- runs only on local and test databases and refuses to run on the live server;
- marks every record it creates and can remove exactly those;
- can be run twice without creating duplicates;
- starts no research runs or provider calls.

Use `.example` domains and emails: the pages show domains that may belong to real businesses.

### 10.2 Companies

Used by the prospect, pipeline, discovery, trade, scoring and dashboard screens. A dash means the pages show no value.

| Company | Country | Category | Domain to seed | Pipeline stage | Value (USD) | Score | Other values shown |
|---|---|---|---|---|---|---|---|
| Westfield Home | US | Furniture | `westfieldhome.example` | Contacted | 240000 | 94 | source Company Web; 246 shipments; decision maker "VP Procurement" |
| Nikko Living GmbH | DE | Furniture retail | `nikkoliving.example` | Qualified | 180000 | 91 | source UN Comtrade; status Verified; 127 shipments (148 on one page); top origin China; 5 verified contacts; intent High 91; 2 decision makers; last activity 8 days ago |
| Nordic Nest AB | SE | Home Décor | `nordicnest.example` | Qualified on one page, Quotation on the board | 125000 | 92 | source UN Comtrade; status Verified; 184 shipments; trade signal High; decision maker "Procurement Director" |
| Maison Moderne | FR | Homeware | `maisonmoderne.example` | Research | 80000 | 87 | source UN Comtrade; status Medium |
| Alpine Living | AT | Furniture | `alpineliving.example` | Research | 52000 | - | |
| Urban Habitat | GB | Furniture | `urbanhabitat.example` | Won | 96000 | - | "PO received" |
| Haven & Ash | GB | Lifestyle | `havenash.example` | - | - | 89 | |
| Raum & Form GmbH | DE | Home & interiors | `raumform.example` | - | - | 89 | 88 shipments; top origin Vietnam; 3 verified contacts |
| NordHaus Living | DE | Furniture importer | `nordhaus.example` | - | - | 86 | 64 shipments; top origin Poland; 4 verified contacts |
| Wohnform Handels GmbH | DE | Home & living retailer | `wohnform.example` | - | - | 88 | 93 shipments; intent High 88; 1 decision maker; last activity 16 days ago |
| Northstar Retail | CA | Retail sourcing | `northstar.example` | - | - | - | scoring queue only |
| Parklife Design | AU | Decorative fabric | `parklife.example` | - | - | - | scoring queue only |

Where the pages disagree, seed one value (suggested: Nordic Nest AB at Quotation, Nikko Living at 127 shipments). The scores are typed-in figures; real scores must still come from the scoring engine or a manual score. "Verified" and "Medium" in the prospect list's Status column are not among the five verification statuses.

One contact is named: **James Davis**, offered as primary contact on `opportunity-new`. Owners should be existing test users.

### 10.3 Fields on the entry forms (`prospect-new`, `add-prospect`, `add-deal`, `opportunity-new`)

| Form field | Values shown | Where it could be stored |
|---|---|---|
| Company name | e.g. Nordic Nest AB | `display_name` |
| Website | `https://` | `primary_domain` |
| Country / market | USA, Germany, United Kingdom | `country_code` |
| Industry / product / keywords | Furniture; Wooden furniture, home décor | `product.primary_product_category` (research-owned) |
| Buyer type | Importer, Distributor, Retailer, Manufacturer | `company.business_model` (research-owned) |
| HS code | 9403 | no field found |
| Lead source | UN Comtrade, Apollo, Manual | no field found |
| Research notes / requirement | free text | a note |
| Opportunity name | e.g. "Westfield Home — Q4 Furniture" | no field (see the decision in item 2) |
| Stage | Research, Contacted, Qualified, Quotation, Negotiation, Won | `internal.opportunity_stage` |
| Estimated value | e.g. 125000 | `internal.opportunity_value` |
| Probability | 50, 60 | `internal.opportunity_probability` |
| Expected close date | date | `internal.expected_order_date` |
| Owner | a user | company `owner_id` |
| Primary contact | James Davis | no field (see item 2) |

### 10.4 Trade (`trade`, `trade-results`)

| Importer | Supplier | Origin | Product | Shipments | Latest | Signal |
|---|---|---|---|---|---|---|
| Westfield Home | Hanoi Woodworks | Vietnam | Wood furniture | 246 | 2026-09-18 | Active |
| Nikko Living GmbH | Guangzhou Furnishings | China | Furniture | 127 | 2026-09-14 | Active |

Headline figures shown: trade signal 82 ("High sourcing activity"); results for "Wooden furniture buyers in Germany": 184 matches, 42 high intent, 126 verified contacts, average fit 87.

### 10.5 Discovery (`discover`, `search-results`, `saved-searches`)

- Search fields: free text (e.g. "Indian wooden furniture buyers in Germany"), product "Wooden furniture", HS code 9403, market (Europe, USA, Global), data source (All, Government Authorities, GLEIF, Search Engines, Website, UN Comtrade, Apollo).
- `discover` shows "24 qualified companies": Nordic Nest AB (Home furniture, 184, UN Comtrade, intent 92), Nikko Living GmbH (Wood furniture, 127, UN Comtrade, 91), Westfield Home (Furniture, 246, Company Web, 94).
- `search-results` shows "128 qualified buyers" for "Wooden furniture · HS 9403 · Germany & Europe": Nikko Living GmbH and Wohnform Handels GmbH, values in 10.2.

| Saved search | Schedule | Last run | Matches | New |
|---|---|---|---|---|
| Wood furniture · Germany (HS 9403, Europe, all sources) | Active | 2 hours ago | 184 | 12 |
| Home décor importers · USA | Weekly | Sep 30 | 326 | 28 |

### 10.6 Scoring (`opportunity-scoring`, `opportunity-score-detail`)

The queue invents 250 records, `TV-0001` to `TV-0250`, all "Pending", repeating these five in order. From the sixth record a number is added to the name ("Westfield Home 2").

| Company | Country | Product / category |
|---|---|---|
| Westfield Home | USA | Home textiles |
| Nikko Living GmbH | Germany | Upholstery fabric |
| Haven & Ash | United Kingdom | Lifestyle products |
| Northstar Retail | Canada | Retail sourcing |
| Parklife Design | Australia | Decorative fabric |

Starting slider values on the score form, each with a free-text rationale:

| Dimension | Value |
|---|---|
| Company Fit | 82 |
| Product Fit | 86 |
| Market Fit | 74 |
| Sourcing Fit | 71 |
| Price Fit | 69 |
| Channel Fit | 80 |
| Sustainability Fit | 62 |
| Growth / Trigger | 77 |
| Decision-Maker Access | 68 |
| Existing Relationship Strength | 45 |
| Data / Evidence Confidence | 91 |

Other fields: recommended product or category (text); next action (Email, Call, Send sample, Send catalogue, Arrange meeting, Research gap, Follow-up); personalized pitch angle (text).

### 10.7 Entity resolution (`entity-resolution`)

| Imported name | CSV row | Candidate legal entity | Trading name | Domain to seed | Match | Action offered |
|---|---|---|---|---|---|---|
| Westfield Home | 12 | Westfield Home LLC | Westfield Home | `westfieldhome.example` | 94% | Confirm |
| Nikko Living | 18 | Nikko Living GmbH | Nikko Living | `nikkoliving.example` | 76% | Review |

### 10.8 Setup screens

**`tanshu-setup`:** the only value shown is the company name "Tanshu Vaidik India Pvt. Ltd.". The other fields are empty with hints: website; overview ("manufacturing capabilities, certifications, production strengths"); products ("name, material, specification, MOQ, price band"); target customer types ("importers, wholesalers, retailers, brand owners, private label buyers"); target markets; strengths ("lead time, MOQ, certifications, sustainability"). Any sample capability is yours to invent and mark as a sample.

**`research-criteria` questions:** what the company sells; who it sells to and where; how it sells; manufacturer, importer, distributor, wholesaler, retailer, brand owner or D2C; own brands or private label; sales channels and retail partners; sourcing model and geography; price and market positioning; relevant decision makers; recent events and buying triggers; evidence supporting the business-model conclusion; potential product gap, growth or sourcing requirement.

**`sources` and `source-enrichment`** (the status text is typed in, not checked):

| Source | Status shown |
|---|---|
| Government / registries | Configured; "Registry sources"; "Available" |
| Trade data | Adapter needed |
| UN Comtrade | Public data; "Connected" |
| Apollo | Connected on one page, "API key needed" on another |
| GLEIF | Public data |
| Search engines | Adapter needed |
| Company website and documents | Crawler needed |
| B2B directories and trade fairs | Source-specific |
| LinkedIn and public profiles | Access restricted |
| Retailer / ecommerce | Crawler needed |
| News / social / OSINT | Policy review |

**`import-data`:** CSV or XLSX, at most 25 MB, first row column names; records: companies, contacts, prospects, trade activity, pipeline opportunities. The page defines no column names. Proposed sample columns: company name, website, country, product, HS code, buyer type, lead source, contact name, notes.

### 10.9 Dashboard sample panels

These are totals, so they should be calculated from records, not seeded. The seed set does not need to reach them.

| Panel | Value shown |
|---|---|
| Total prospects | 2,846 (+18.4%; 2,403 last month) |
| High intent buyers | 384 (+12.7%; 13.5% of prospects) |
| Trade records | 1.24M (+8.2%; 31 countries) |
| Pipeline value | $4.82M (+21.6%; weighted $1.74M) |
| Board column counts | Research 24, Contacted 18, Qualified 11, Quotation 7, Won 4 |
| Prospects by source, last 30 days | five bars with no labels or figures |
| Priority accounts | Westfield Home 94, Nikko Living 91, Haven & Ash 89 |
| Recent prospects | Nordic Nest AB (92, Qualified) and Westfield Home (94, Contacted), both trade signal High |

### 10.10 Test cases for screens already connected

Useful in the same command: claims in all five verification statuses, a restricted source, an open conflict, gaps, one suggestion of each type, and companies scored high, medium, low and "not enough data".

**For the live server:** no sample data. Real values are needed instead, supplied and approved by the business: the Tanshu products and capabilities, the scoring weights and the stage list.

## 11. Screens that work but are missing details

These screens use real data. The gaps below were seen while connecting them (2026-10-31 to 2026-12-02, headings and controls checked again on 2026-12-03). Bugs are listed separately under "Errors and safety issues".

### Needs backend work

| Screen | Missing | What is needed |
|---|---|---|
| All pages (header) | The global search box ("companies, contacts, HS codes") does nothing; Ctrl/Cmd+K only focuses it | One search across companies and contacts. HS codes have no data yet |
| All pages (sidebar) | The Prospects badge "128" is typed in | A prospect count (follows item 2) |
| Sign in, Settings | No forgotten-password reset; no list of users; no way to edit, activate, deactivate or rename an account | Password reset and user management endpoints |
| Companies list | No category, contact count, trade count or score columns; cannot sort, filter or search by creator | Return and sort these in the list (see item 2) |
| Company page: score tiles and scoring | The headline scores and sales recommendation fields (`opportunity.*`) are always empty; the scoring engine does not fill them | Fill them, or say they are retired |
| Company page: profile score | Every researched value is unverified, so scores stay low; explanations contain raw field keys | Real scoring rules; readable labels in explanations; a way for a person to verify a value |
| Company page: opportunity brief | No product recommendations; "key contacts" are only the first five by name | Tanshu capabilities (item 3); a real ranking rule |
| Company page: profile | Money values have no currency; engagement fields show empty although `engagement/get` has values | Store a currency; fill or remove the engagement fields |
| Company page: identity | No parent, subsidiary, brand or duplicate information | Item 6 |
| Company page: research | A run shows who asked only as an id | `requestedByName` |
| Company page and Evidence review: evidence and gaps | Evidence cannot be added or corrected by a person; a gap cannot be closed or marked "will not resolve"; a decided conflict cannot be reopened | Endpoints for these, if the business wants them |
| Company page: source coverage | Only Business Model asks for more than one kind of source, so only it can appear as short of sources | Set source minimums for other fields |
| Company page: suggestions | Only research-gap suggestions exist, with an empty body and no confidence | A suggestion source for the other types |
| Contacts list and contact page | No country, no owner, no creator name; every contact is "user provided" with no confidence; only one filter at a time | Add the fields; allow several filters; a way to verify a contact |
| Contact page: history | Does not show when a note was edited, who finished or cancelled a follow-up, or whether a note has replies | Add `updatedAt`, the acting person and a reply count to timeline items |
| Follow-ups | Search covers only title and subject; sorting by due date puts undated items first; a follow-up can only be assigned to yourself; messages are stored but never sent | Wider search; undated last; user list; sending is a separate decision |
| AI Research | No search or date filter (the server ignores them); no requester name; a run cannot say clearly how many paid searches it used | Apply the filters; add the name; one explained search count |
| Dashboard | Sample panels (item 9) | Item 9 |

### Frontend work only (no action for you)

| Screen | Missing |
|---|---|
| AI Research and company page | No button to stop a running research (`run/cancel` exists) |
| Research warning | Does not yet say that a finished run also saves a score |
| Company page | No score history; no company-wide timeline; notes cannot be added to a company without a contact |
| Contact page | No replies to notes; a note cannot be linked to a follow-up |
| Field schema | "Export schema" is disabled |
| Settings | No scoring setup screen (the endpoints exist) |

## Smaller requests

- A list of active users (id and name), so owner and assignee can be chosen. Today only "me", "keep" or "remove" is possible.
- Activate a registered account through the API, and rename an account.
- A creator name on contacts (companies have it).
- A version check on updates; today the last write silently wins.
- Restore for deleted companies, or at least a warning field listing what a delete will hide.

## 1. Errors and safety issues

Seen while testing between 2026-10-31 and 2026-12-02. Not re-tested on today's code.

**Server errors (500)**
- `contact/get_all` with `filter_key=doNotContact` and a value other than true or false (raw error text in the response).
- `action/get_all` with `filter_key=companyId&filter_value=abc` (raw error text).
- `action/update` clearing `due_at` on an open or in-progress follow-up.
- The generic filter pair with a bad value on the research run, claim, conflict, gap, suggestion and score lists.

**Safety**
- `note/create`, `note/update`, `profile/field/clear`, `conflict/resolve`, `suggestion/accept`, `suggestion/dismiss` and `score/create` act on parameters in the address with no body, so note text and ids can end up in access logs.
- Delete endpoints also accept the id in a JSON body.
- An empty `company_id` on the claim, conflict, gap and suggestion lists returns every company's rows.
- `auth/register` stores the requested role on the inactive account, so activating it could grant ADMIN.
- Deleting a company hides all its contacts and follow-ups, including do-not-contact flags, with no restore.
- Follow-ups can be created or scheduled for a do-not-contact contact. The frontend blocks this; the server does not.
- A deleted contact's follow-ups stay live, and a deleted do-not-contact person can be added again without the flag.

**Deployed server**
- `NUM_PROXIES` is fixed at 0, so behind nginx the sign-in and registration limits are shared by all visitors. Please make it a setting.
- The API's nginx site logs query strings.

**Validation and behaviour**
- A number is accepted as a company, contact or follow-up name, and `"yes"` as `do_not_contact`.
- A follow-up time without a zone is read as UTC.
- The research run list ignores `search_key`, `from_date` and `to_date`.
- Suggestions about a conflict stay "waiting" after the conflict is decided.
- `suggestion/accept` creates an unassigned draft, although the description says it is owned by the caller.
- A run reported "thresholds met" with identity confidence 65.
- Question: what is the difference between `groundedQueriesUsed` and `cost.searches`? They differ on most runs.

## Housekeeping

- Three leftover test accounts in the local database need deleting: user #4, one `smoke-…` manager, and one inactive `smoke-reg-…` account stored as ADMIN (do not activate it).
- `docs/api-contract.md` is out of date where it says there is no opportunity score and that the frontend is not wired to the API.

## Found on 2026-12-09 (checks against the local main database; for the backend developer)

1. **New companies start a paid research run by themselves.** The local `.env` has `RESEARCH_AUTO_ON_CREATE=true`. Creating a company through `company/create` (so also the Add company screen and an import) queued a run within a second; three of five test runs were already running and used 26 grounded searches before they were cancelled. The screens do not say this. Please either keep it off for ordinary creation, or tell the frontend what the response is (a `researchRunId` in the create answer would let the screen say "research started" and offer to cancel).
2. **A run of a deleted company cannot be cancelled.** `research/run/cancel` answers 404 once the company is deleted, and the run keeps going. Cancelling (or auto-cancelling on delete) should work for these.
3. **Merge probe wording.** `company/merge_preview` is a GET; a PUT answers 405 (fine, noted only because the older notes name no method).
4. **Import:** an unknown `batch_id` on `update_mapping` answers 400, not 404; `legal_entity/data/get` with no extra parameter answers 400. Both read as "validation first, lookup second", which is consistent but differs from the notes.
5. **Backend notes still saying things that differ from what the server does** (seen on the sample database, 2026-12-07): `differentiators` on the Tanshu profile is text, not a list; an unknown `sort_by` on the pipeline list and the scoring queue is a 400, not "last"; the timeline's `updatedAt` is a few microseconds later than `occurredAt` on a brand-new item, so "updatedAt later than occurredAt" cannot mean "edited"; a company merge moves `updatedAt` on every note it moves.
6. **Still open from earlier lists:** `company_id`/`contact_id`/`action_id` accepted in a JSON body on DELETE; write endpoints that read their parameters from the address with no body (note, conflict resolve, suggestion accept and dismiss, profile clear, score create, run create); a number accepted as a company or contact name; the text "yes" accepted as `do_not_contact`; no version check on updates (the new `expected_updated_at` in L3 would fix it once the frontend sends it).
7. **Housekeeping for the owner (the frontend cannot do these):** delete the leftover accounts #4, #5 and #6 (`smoke-reg-…`, stored as ADMIN, never activate it) in the admin site; five temporary test companies (#127 to #131, "ZZ-TMP-…") and runs 26 to 30 from 2026-12-09 are soft-deleted / cancelled and can stay hidden.

## Found on 2026-12-11 (sales list fields; checked on the sample database)

The three sales LIST fields (`opportunity.recommended_product_selection`, `opportunity.likely_objections`, `opportunity.recommended_outreach_channel`) cannot be corrected once filled:
- `profile/field/update/` ADDS the sent items to the stored list instead of replacing it (a person's earlier list entry is never superseded, because `_is_correction` for MANY needs a matching `source_id`, and a person's entry has none).
- `profile/field/clear/` answers 200 "Field cleared" but the list keeps every item: the empty claim does not supersede the earlier ones either. Seen: `['a','b','c','x']` after three clears.
- No call removes one item.
- Items are matched ignoring letter case and spacing, so "MOQ" and "moq" are one item (fine, but worth stating in the API text).

Wanted: a way to replace the whole list (or remove an item), and a clear that empties it. Until then the app only ADDS items and offers no "Clear value" on these fields.

**Import and lead source (2026-12-11, sample database):** the import accepts a lead source only as the exact code in capitals (`TRADE_FAIR`). A spreadsheet that says "Trade fair" or "referral" gets a row error for each such row. Accepting the readable names, and any letter case, as the profile's stage already does, would save people a round trip. The app lists the codes beside the mapping for now.

**Scoring setup v3 on the main database (2026-12-11, read only):** its `formulaDescription` says "No priority tiers", but its `priorityThresholds` are `{HIGH: 70, MEDIUM: 40}`, and scores do get a tier (#50: 13, LOW). The Settings card shows both, so people read a contradiction. v2's text was correct for v2 (no thresholds). Since an active setup cannot be edited, fixing it needs a new version. Also on main: the six retired score fields (`opportunity.volume_potential_score` and the rest) are still APPROVED in the dictionary, so `profile/get` lists them, always empty. The app now hides them; the backend note says an admin retires them in the admin site.

**Forgotten password (2026-12-14):** the screens are built. For the live server please set `PASSWORD_RESET_URL=https://tanshuai.checkour.work/reset-password` and a mail server (`EMAIL_HOST`, `EMAIL_FROM`); until then no email is sent although the form answers 202. Seen on the sample server: the reset link works only if the person has not signed in since it was requested (documented), so someone who remembers the password and signs in kills their own pending link; fine, but worth a line in the email text.

**Send an email follow-up (2026-12-14):** built and tested against the sample server only (mail written to files). To send for real the live server needs a mail server and a sender address (`EMAIL_HOST`, `EMAIL_FROM`, see the password reset note above). Seen: sending a follow-up marks it Done with the outcome "No response" at once; if the person later reopens it, `sentAt` stays, so the screen shows "Sent by email" on an open follow-up and offers "Send email" again: an accidental second email to the contact is one confirmation away. Say if sending again should be refused when `sentAt` is set.

## Fit setups: no list endpoint (2026-12-14)
`scoring/fit/config/get/` reads one setup by id (or the active one) and `activate` changes one, but there is no list of all fit setups. The Settings screen has to ask for ids 1, 2, 3 … in turn and stop when a batch of five finds none, so a gap of five ids would hide later setups. Please add `scoring/fit/config/get_all/` like `scoring/config/get_all/`. Also: a stored fit score has no single-score read, so its five criteria can be shown only for a score just calculated.
