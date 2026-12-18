# Binding log

Evidence for each binding step. Newest first.

## 2026-12-02: source coverage on the company page (research/coverage/get) — status: BOUND (read-only). ADMIN, MANAGER and SALES verified

**Approval:** the owner said "Proceed" after the recommendation to ADD this to the existing card. Local backend only; the live site was not touched. Nothing created or changed.

**Scope (one endpoint):** the "Research source coverage" card keeps its table of 16 source types and its list of web pages, and gains: "N of 12 source layers have evidence" (a closed list with entries and latest date, "None stored" otherwise), the fields with too few kinds of source, the number of fields with evidence, and the open research gaps by reason.

**Step 1, schema (fetched 2026-12-02):** 57 paths, unchanged since 2026-12-01; the backend code of this endpoint is unchanged (`e0ce8f2`).

**Step 4, backend (`docs/smoke/research-coverage-curl.sh`, read-only):** 401 without or with a bad token; other methods 405; missing, empty or invalid `company_id` 400; unknown, huge or deactivated company 404; a repeated id takes the last. **All 22 companies match** the current claim list (layer status, entries, fields, latest date; every source type belongs to a layer), the open gap list, the profile (fields with a claim) and the dictionary (minimum kinds of source), identically for the three roles: 0 differences.

**Step 6, UI (`docs/smoke/company-coverage-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 33 of 33.** The first run stopped after 10 passes because the test waited for the word "Loading" to disappear and a web page title of #124 contains it; the wait now names the app's two messages.
- REAL: one request per page; existing table and pages kept; layers, short fields, counts and gaps equal the server on #50, #124 and #15; re-read on an evidence change; missing and invalid companies; five widths; the three roles.
- SIM (stand-in; UI logic only): unknown state, missing or impossible numbers, left-out parts read "Unknown", hostile and long text, loading, switching company, 500 with retry, unreachable, 404, evidence list failing while coverage shows.

**Regressions:** `company-sections-ui` (READ_ONLY=yes) 32/32, `company-detail-ui` 20/20. Lint and build pass.

**Observed (report to the backend owner):** only `company.business_model` asks for more than one kind of source (3), so the "too few kinds of source" list can only ever show that field; a layer's `fieldCount` counts a field twice when two source types back it, so it is not shown.

**Not deployed:** the live site gets this after a new build is copied up; whether the live backend already has the two new research endpoints was not checked.

**Proposed commit:** `feat(research): show source layers and gaps in the coverage card`

## 2026-12-01: the opportunity brief on the company page (research/brief/get) — status: BOUND (read-only). ADMIN, MANAGER and SALES verified

**Approval:** the owner restarted the backend and said to proceed. Read-only; nothing created, changed or run.

**Scope (one endpoint):** the company page's "AI opportunity brief" card now shows the server's brief, titled "Opportunity brief" (the server's own note says no model wrote it): the note, six profile facts with status and claim count, product recommendations from the newest run, up to 3 waiting suggestions, up to 5 contacts, the latest score and the open conflict and gap counts. It replaces four profile fields; "Sales Thesis" and "Evidence of Buying Trigger" are no longer in this card (they remain in the profile card).

**Step 1, schema (fetched 2026-12-01 after the restart):** 57 paths; new `research/brief/get` and `research/coverage/get`; no earlier path or schema changed.

**Step 4, backend (`docs/smoke/research-brief-curl.sh`, read-only):** 401 without or with a bad token; other methods 405; missing, empty or invalid `company_id` 400; unknown, huge or deactivated company 404; a repeated id takes the last; every role reads. **All 22 companies' briefs match** `company/get_all`, `profile/get`, `scoring/score/get_all`, `suggestion/get_all`, `contact/get_all`, `conflict/get_all` and `gap/get_all`, identically for the three roles: 0 differences.

**Step 6, UI (`docs/smoke/company-brief-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 38 of 38** (37 on the first run: one faulty text match in the test, fixed).
- REAL: one request per company page; facts, suggestions, contacts, score and counts equal the server on #50, #122, #14 and #15; no do-not-contact person, email or phone in the card; contact links; missing and invalid companies; six widths; the three roles.
- SIM (stand-in; UI logic only): **product recommendations** (none exist on the server), unknown and missing values, hostile and long text, loading, switching company, 500, unreachable, 404, and the re-read after a score or a suggestion decision.

**Regressions:** `company-sections-ui` (READ_ONLY=yes; checks 4, 16 and 21 updated) 32/32, `company-detail-ui` 20/20, `company-contacts-ui` 24/24, `company-profile-ui` 39/39, `company-suggestions-ui` 43/43, `company-score-ui` 41/41, `score-create-ui` 30/30, `company-gaps-ui` 36/36. Lint and build pass.

**Observed (report to the backend owner):** no product recommendation exists because the Tanshu capability catalogue is empty (0 rows, read-only database query) and the fit step skips without capabilities; the brief's `keyContacts` are simply the first five names, so the card calls them "Contacts".

**Not bound: `research/coverage/get`.** Looked at once on #50: 12 named source layers (3 found), fields below their minimum number of source categories (1), open gaps by reason. The current coverage card counts 16 source types and lists the pages used, which the new answer does not.

**Not verified:** real product recommendations; a brief with a conflict decided or a run finishing while open (existing refresh events).

**Proposed commit:** `feat(research): show the server's opportunity brief on the company page`

## 2026-12-01: scoring setup v1 activated and the first score created (scoring/score/create and score/get) — status: BOUND. MANAGER and SALES successful creation not verified

**Approval:** the owner chose "You activate it" (activate setup v1 and create ONE score on #50), set a new Admin password with `changepassword` and gave it in chat (not stored in the repo). **The approval is now used up.**

**Before:** schema unchanged (55 paths). The only setup was DRAFT v1 with the same weights, thresholds, minimum and `updatedAt` as earlier; 0 scores. In the backend code only `score/create` and the `score_company` management command create scores; activating triggers nothing.

**Activation (curl-style script, no screen for it):** 401 without a token; MANAGER 403 and ADMIN 404 on a setup that does not exist; empty body 400; `PUT scoring/config/activate/ {"config_id": 1}` 200 "Scoring config activated" (approved by Admin, 2026-12-01T15:06:21Z), content identical; a second activation 409; still 0 scores. **v1 is now frozen with its PLACEHOLDER weights.** `activate` stays unbound in the app.

**The score (`docs/smoke/score-real-ui-smoke.cjs` with `CREATE_FOR=50`, ADMIN, from the screen): 17 of 17.** Three clicks in the same instant sent one create (201). Score #1 on #50: overall 13, LOW, by SYSTEM, no research run; 8 of 11 dimensions have data (none for Price fit, Decision-maker access, Existing relationship strength). The screen matched `score/get` field by field (overall, priority, explanation, 11 values, weights, evidence counts, reasons) after creating and after reopening; five widths with every "Why" open; MANAGER and SALES see the same, SALES cannot press the button.

**After:** companies, contacts, follow-ups, suggestions, research runs, claims, conflicts, gaps and #50's profile identical to before. Only the setup's status/approval fields and the one score changed. `docs/smoke/score-read-curl.sh` rerun with the real score: list equals detail, SALES equals MANAGER, refusals as before; the generic filter pair with a bad or missing value is still a 500 with raw text.

**Test updates:** `score-create-ui-smoke.cjs` now skips its two real refusals while a setup is active instead of stopping (30 of 30; nothing sent). `company-score-ui-smoke.cjs` check 5 ignores the "Show the whole explanation" button (40 of 41 before the fix, 41 of 41 after). `score-create-curl.sh` is unchanged and still stops while a setup is active. Lint and build pass. No app code changed.

**Observed:** the server's explanation and reasons contain raw keys (such as `DATA_EVIDENCE_CONFIDENCE`, `company.business_model`); shown as sent. The measure is evidence-weighted coverage, so 13 means little is known and verified, not a poor customer.

**Not verified:** a successful creation by MANAGER or SALES; a score with a research run, a second score on one company, HIGH or MEDIUM priority, or no overall score (stand-in only).

**Backend, seen the same day:** commit `e0ce8f2` adds `research/brief/get` and `research/coverage/get`; the running server started before it, so they are not in the schema until a restart.

**Proposed commit:** `test(scoring): verify a real score on the company page`

## 2026-12-01: "Score this company" on the company page (scoring/score/create) — status: built, NOT bound (no score has ever been created)

**Approval and block:** the owner chose "You activate it" (activate setup v1 and create ONE score on #50) and then asked to reset the forgotten Admin password. The command that would have set it was **denied by the session's permission check**; it was not retried another way. So nothing was activated and no score was created. The owner can set the password with `.venv/bin/python manage.py changepassword admin@tradepilot.local` in the backend folder.

**Scope (one screen action):** a "Score this company" button on the "Profile score" card, behind a confirmation that says a score is permanent. Enabled for the creator, the sales owner, MANAGER and ADMIN.

**Step 1, schema (fetched again 2026-12-01):** unchanged. `POST scoring/score/create/ {company_id}`; 201 score with components; 400, 401, 403, 404, 409.

**Step 4, backend (`docs/smoke/score-create-curl.sh`, refusals only): 26 checks, no difference.** 401 without or with a bad token; other methods 405; missing or invalid `company_id` and bad JSON 400; unknown, huge or deactivated company 404; injected score fields on an unknown company 404; SALES on a company it neither created nor owns 403; **real company with no active setup 409** (MANAGER, and SALES on its own company). The server also reads `company_id` from the address with no body (seen with an unknown id). Stored scores 0 before and after.

**Step 6, UI (`docs/smoke/score-create-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 35 of 35.**
- REAL: nothing sent until "Yes, score it"; one request with only the company id; the 409 shown in plain words; Cancel and Close; permissions for SALES; scores still 0.
- SIM (stand-in; UI logic only): **the successful save**, same-tick clicks send one request, re-read afterwards, failed re-read, 403, 404, other 409, 500 and no answer ("may already have been saved", Check), switching company, four widths.

**Regressions:** `company-score-ui` 41/41 (one check updated for the new button), `company-detail-ui` 20/20 (SALES now causes four `company/get` calls, was three), `company-profile-ui` 39/39, `company-contacts-ui` 24/24, `company-sections-ui` (READ_ONLY=yes) 32/32. Lint and build pass.

**Not verified:** a successful score creation and a real score on screen; ADMIN.

**Found while reading the backend code (report to the backend owner):** `auth/register` stores whatever role the request asks for on the inactive account, and the admin site's "Activate selected users" does not change it. The leftover test account `smoke-reg-1793431273@example.com` (#6) is stored as **ADMIN**, inactive: delete it, do not activate it.

**Proposed commit:** `feat(scoring): score a company from the company page`

## 2026-12-01: the latest score on the company page (scoring/score/get_all and get) — status: list BOUND, detail built but NOT bound

**Scope (one screen section):** a "Profile score" card on the company page, before "Opportunity scoring": what a score means, the latest overall score and priority, when and how it was made, the server's explanation, the eleven dimensions with value, weight, evidence count and reason. No button; nothing is scored or activated from here.

**Step 1, schema (fetched 2026-12-01 after the owner restarted the backend):** 55 paths; six new `scoring/*`; no earlier path or schema changed.

**Step 4, backend (`docs/smoke/score-read-curl.sh`, read-only):** 401 without or with a bad token; other methods 405; `company_id` missing/deactivated/huge 404, invalid 400; `limit` 0 and 101, a page past the end, bad `sort_by` and tier 400; repeated `company_id` takes the last; SALES reads; `score/get` missing/invalid id 400, unknown 404. **Server fault: `filter_key=companyId` with a bad or missing value is a 500 with raw text** (never sent by the app). Scoring setups: only DRAFT v1, formula text "PLACEHOLDER, not approved". **Stored scores: 0**, so no real score body was ever seen.

**Step 6, UI (`docs/smoke/company-score-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 41 of 41.**
- REAL: the one list request and its settings, no detail request when empty, the empty state, placement, no button, another company, missing and invalid links, retry, MANAGER and SALES, nothing but reads.
- SIM (stand-in shaped from the backend's serializers; UI logic only): full score, null vs zero, weights and evidence counts, order, no overall score, priorities, hostile and long text, unknown values, five widths, loading, switching company, 500, unreachable, 404.

**Regressions:** `company-detail-ui` 20/20, `company-contacts-ui` 24/24, `company-profile-ui` 39/39, `company-gaps-ui` 36/36, `company-suggestions-ui` 43/43, `company-sections-ui` (READ_ONLY=yes) 32/32. Lint and build pass. No data created or changed.

**Not verified:** a real score on screen (`score/get` success); whether an empty `company_id` lists every company's scores; ADMIN; suites that create data.

**Proposed commit:** `feat(scoring): show a company's latest score`

## 2026-12-01: the creator's name on companies (company/get_all and company/get, `createdByName`) — status: BOUND (read-only). ADMIN not verified

**Scope (one screen addition):** a "Created by" column after Owner on the Companies list, and a "Created by" fact on the company page. Contacts get none: the server sends no creator name for them.

**Step 1, schema (49 paths, fetched 2026-12-01):** `Company.createdByName` is a string, not listed as required. Get, create and update all answer with the same `Company` record. No sort or filter option for the creator.

**Step 4, backend (`docs/smoke/company-creator-curl.sh`, read-only): all 9 checks OK.** 401 without or with a bad token; all 22 companies carry an id and a name (Admin 12, Manager 5, Sales 5); one name per id; the single record agrees with the list for every company; the name equals the signed-in account's name (MANAGER, SALES); SALES sees the same. `values=createdByName` works. `sort_by=createdByName` and `filter_key=createdById` are 400; searching "Sales" finds nothing.

**Step 6, UI (`docs/smoke/company-creator-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 33 of 33.** The first version passed 28 of 28, but its 1280px screenshot showed "Unassigned" cut in two: seven cards in one row were too narrow. Cards are now four per row below 1400px and seven from 1400px; the suite checks ten widths (320 to 1920) for cut words.
- REAL: unchanged list request, column order, no sorting on it, all rows match the server, a company created by one person and owned by another (#48) and one with no owner (#124), MANAGER and SALES.
- SIM (stand-in; UI logic only): id without name ("User #7"), neither ("Unknown"), hostile and very long names, the page after a save (the save was answered by the stand-in; every other write was aborted and none was attempted).

**Regressions** (MANAGER in the ADMIN slots): `companies-list-ui` 21/21, `company-detail-ui` 20/20 (now checks the creator too), `company-contacts-ui` 24/24. Lint and build pass. No data created or changed.

**Not verified:** ADMIN; a real save (the schema says it returns the same record); suites that create data.

**Proposed commit:** `feat(companies): show who created each company`

## 2026-12-01: the dashboard (server counts and newest companies; samples kept and marked) — status: BOUND (read-only). ADMIN not verified

**Owner's choice:** show what the server can count and keep the sample panels, clearly marked.

**Scope (one screen):** greeting with the signed-in user's name; four counts (companies, contacts, follow-ups to do for everyone with overdue and "assigned to you", suggestions waiting); the five newest companies; Refresh. Below it, the seven sample panels, under a "Demo data below" notice, each tagged "Sample"; the three sample priority accounts are no longer links and the sample period box is off. Removed: the "Demo data" page badge, "Aakash" in the greeting, the sample description line.

**Step 1, schema (49 paths, fetched 2026-12-01):** `companies/company/get_all`, `companies/contact/get_all`, `notes-actions/action/count` (its description names dashboards), `notes-actions/suggestion/get_all` (leaves out deactivated companies).

**Step 4, backend (`docs/smoke/dashboard-curl.sh`, read-only):** 401 without or with a bad token on all five reads; SALES gets the same totals. Company total equals the whole list and the newest five are the latest by creation time; contact total equals the sum over active companies; follow-up counts (everyone and "me", MANAGER and SALES) equal the lists status by status, overdue too; waiting suggestions equal the sum over active companies. Seen: 22 companies, 28 contacts, 26 follow-ups (11 to do, 11 overdue), 36 suggestions waiting. **New since 2026-11-01: company records carry `createdByName`** (not shown yet).

**Step 6, UI (`docs/smoke/dashboard-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 31 of 31, first run and again on the final code** (between them one CSS line: the sample period box's arrow overlapped its text, seen in a screenshot).
- REAL: the requests and their settings, counts and greeting, newest list, notice and tags, links, Refresh, 375px, SALES, no write.
- SIM (stand-in; UI logic only): zeros, empty list, wrong-shaped numbers, hostile and long text, one failed read with retry, failed company read, half-failed follow-up read, unreachable, slow read, leaving while loading.

**Regressions:** signing in now makes these reads, so five older suites counted the dashboard's requests: badge 21/24, companies list 19/21, contacts list 18/20, company contacts 23/24, suggestions 42/43 before their checks were updated; after: 24/24, 21/21, 20/20, 24/24, 43/43. Also `suggestion-decide-ui` 40/40 (dry, nothing decided), `followups-list-ui` 44/44, `evidence-review-ui` 34/34, `contact-detail-ui` 27/27, `company-detail-ui` 20/20. With MANAGER standing in for ADMIN (temporary copies expecting Manager): `me-ui` 17/17, `refresh-ui` 20/20, `logout-ui` 15/15, `login-ui` 21/21 (the unmodified first three stopped waiting for "Administrator"). Not rerun: suites that create data. Lint and build pass. No data created or changed.

**Not verified:** ADMIN; the suites that create data.

**Proposed commit:** `feat(dashboard): show server counts and the newest companies`

## 2026-12-01: run details on the AI Research screen (research/run/get) — status: BOUND (read-only). ADMIN not verified

**Owner's choice:** run details rather than the dashboard.

**Scope (one screen action):** each row of the run list has "Details". It opens a panel above the table with the company link, status, why the run ended, times, identity confidence, the override reason, searches, estimated cost and every step. One run at a time; Close, Hide or Escape closes it; Refresh reads it again; a filter, sort or page-size change closes it. The company page's research card now shares the same display (`RunBody.jsx`).

**Corrected label (both screens):** "Paid searches used" showed `groundedQueriesUsed`, but the API calls `cost.searches` "Grounded searches that ran (the paid ones)" and the two differ on 7 of 8 runs (run 20: 15 and 27). Now two lines: "Grounded searches counted" and "Paid searches that ran".

**Step 1, schema (49 paths, fetched 2026-12-01):** `GET research/run/get/?run_id=` (required) -> run + `steps[]` + `cost {estimatedUsd, searches, unpricedCalls}`; any signed-in user.

**Step 4, backend (`docs/smoke/research-run-get-curl.sh`, read-only):** 401 without or with a bad token; 405 other methods; 400 missing, empty, text, 0, negative, decimal; 404 unknown, huge and the unlisted ids 4 to 6 and 8 to 19; a repeated id takes the last; an unknown parameter is ignored; SALES reads. All 8 listed runs: the run equals its list row, step ids and positions unique and in order, step searches add up to the run's, cost is "$" text, SALES gets the same. Seen: step status DONE (78) and SKIPPED (10); every failure code empty.

**Step 6, UI (`docs/smoke/research-run-details-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 29 of 29 on the final code.** The browser blocks `research/run/create` and `cancel`.
- The first run was also 29/29, but its measurements showed the panel title landing 1px from the top edge after scrolling; spacing added, check 6 tightened, rerun.
- REAL: all 8 runs field by field and step by step, one request per open, keyboard, focus, scrolling, Refresh, closing on list changes, 1280px and 375px, company link, SALES, no write, runs identical afterwards.
- SIM (stand-in; UI logic only): running run (not polled), step order, unpriced calls, failure code, hostile and long text, unknown values, slow older answer, close while loading, 404, 500 with retry, unreachable.

**Regressions:** `research-list-ui` 32/32 (its row check now reads the first line of the Run cell), `research-ui` 36/36. Lint and build pass. No data created or changed.

**Not verified:** ADMIN; a real running or failed run; a real step with a failure code; unpriced calls on real data.

**Proposed commit:** `feat(research): show a run's steps and cost on the AI research screen`

## 2026-11-30: the AI Research screen (research/run/get_all across companies) — status: BOUND (read-only). ADMIN not verified

**Owner's choice:** AI Research rather than the dashboard.

**Scope (one screen):** `/research` ("AI Research" in the sidebar) lists every research run: run, company (link), status and stop reason, requested, finished, identity confidence, searches used; status filter, sort by status, requested or searches, 10 to 100 per page, Refresh. A line says runs are started on a company's page and cost money. Removed: the sample "Research a company" box, its "Run AI research" button and the "Research output" panel.

**Step 1, schema (49 paths, fetched 2026-11-30):** `GET research/run/get_all/` with company_id, status, lane, search_key, from_date, to_date, sort_by, sort_order, page_num, limit and the generic filter pair.

**Step 4, backend (`docs/smoke/research-list-curl.sh`, read-only):** 401, 405, 400 bad limit, page, sort, order, status, lane and ISO date; 404 unknown or deleted company; every status; sorting; SALES gets the same 8 runs; newest first by default; every run belongs to an active company with that name. **Bugs: `search_key`, `from_date` and `to_date` are accepted and ignored (a nonsense search and a future date return every run, also with `company_id`); `filter_key=companyId&filter_value=abc` is a 500 with raw text.** `sort_by=companyName` is a 400.

**Step 6, UI (`docs/smoke/research-list-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 32 of 32 on the final code.** The browser blocks `research/run/create` and `cancel`.
- Earlier runs: 30/31 twice (the test compared request settings by their order; fixed). The screenshot showed the last column cut off at 1280px, so the table was tightened and check 3b added.
- REAL: one request, total and every row against the server, each status, six sort orders, page size, Refresh, company link, link to Companies, all columns at 1280px, 375px, SALES, no write, the 8 runs identical afterwards.
- SIM (stand-in; UI logic only): running run, hostile and long text, unknown values, several pages, shrunken list, empty, slow older answer, 500 with retry, unreachable.

**Regressions:** `research-ui` 36/36, `evidence-review-ui` 34/34. Lint and build pass. No data created or changed.

**Not verified:** ADMIN; a real running or failed run; paging with real data (8 runs fit one page).

**Proposed commit:** `feat(research): connect the AI research screen to the run list`

## 2026-11-30: the Evidence review screen — status: BOUND (read-only; reuse of bound endpoints). ADMIN not verified

**Why this screen:** the master prompt's S10 lists it with the dictionary, profile and evidence endpoints; dashboard and research screens are listed as LATER.

**Scope (one screen):** `/evidence-review` shows a company chooser, or for `?id=<n>` the company name, four counts (fields with a value, conflicts waiting, open research gaps, evidence entries in use) and the evidence list with its conflicts (MANAGER and ADMIN can decide them, as on the company page). The company page's evidence card and workflow step 06 link to it. Removed with the sample content: "Corroborated facts" and "Save review" (the server has no such value and nowhere to save review notes). "Proceed to scoring" became a link labelled as sample data.

**Step 1, schema (49 paths, fetched 2026-11-30):** `companies/company/get`, `profile/get`, `evidence/claim/get_all`, `evidence/conflict/get_all`, `research/gap/get_all`, all already bound.

**Step 4, backend (`docs/smoke/evidence-review-curl.sh`, read-only):** for each of the five: 401 without or with a bad token, 400 for a non-number id, 404 unknown and deleted company, SALES reads. On #50, #105 and #14 the answers agree: the profile's conflict marks equal the open conflicts, each open conflict has its claims in the list, the profile's open gaps equal the open gap rows, every row belongs to the company, SALES gets the same rows. `evidence-claim-curl.sh` was not re-run (it creates a temporary company).

**Step 6, UI (`docs/smoke/evidence-review-ui-smoke.cjs`, own dev server on 5175, installed Chrome): 34 of 34.** The browser blocks `resolve`.
- First run 31/34: the company was read twice (StrictMode runs effects twice and that read was not shared). Fixed with `loadCompany`.
- REAL (#50, #105, #14, #47, 999999): chooser and search, one read per source with the company id, counts and list against the server, conflicts, decision form opened and cancelled, re-read on change, 375px, company changes, not found, invalid links, entry points, SALES, no write sent, data unchanged.
- SIM (stand-in; UI logic only): one failed count with retry, failed and unreachable company read, hostile long name.

**Regressions:** `company-sections-ui` 32/32 with `READ_ONLY=yes`, `conflict-ui` 36/36 (no decision), `company-detail-ui` 20/20. Lint and build pass. No data created or changed.

**Not verified:** ADMIN; a real decision made from this screen (the same form made the one approved decision on the company page).

**Proposed commit:** `feat(evidence): connect the evidence review screen to the server`

## 2026-11-30: PUT notes-actions/suggestion/accept/ and dismiss/ — status: BOUND. One real decision each. Both permanent. ADMIN not verified

**Scope (one screen action, deciding a suggestion):** "Accept" and "Dismiss" on each waiting suggestion in the company page's card. Accept opens a form (title, priority, due time, assign to me, message; only changes are sent) and says it creates one follow-up that is a draft unless it has both a person and a due time. Dismiss requires a reason. One form at a time; filters, pages and other buttons are held while it is open. A suggestion naming a contact who is marked Do not contact, is gone, or cannot be checked can only be dismissed. After a decision: a note (with a link to the new follow-up), the list, the sidebar badge and the engagement summary are read again.

**Step 1, schema (49 paths, fetched 2026-11-30):** `accept` `{suggestion_id, assigned_to_id?, due_at?, priority?, title?, message?}` -> `{suggestion, action}`; `dismiss` `{suggestion_id, decision_reason}` -> the suggestion; any signed-in person; a second decision is a 409.

**Owner's approval (asked before any real decision):** dismiss #6, accept #2 on company #50, keep the follow-up.

**Step 4, backend (`docs/smoke/suggestion-decide-curl.sh`, refusals only, no real suggestion id):** 401, 405, 400 for a missing or bad id, body, reason (blank, null, over 5,000) and optional values, 404 for a never-existing or huge id (MANAGER and SALES). Both also read `suggestion_id` and the reason from the address with no body (observed with a nonexistent id). The id is looked up after the field rules; `assigned_to_id` 999999, a date-only `due_at`, a time without a zone and `message: ""` passed the field rules (404), so what they do on a real suggestion is NOT verified. All 38 suggestions and 25 follow-ups identical afterwards.

**Step 6, UI (`docs/smoke/suggestion-decide-ui-smoke.cjs`, own dev server on 5175 because another project holds 5174, installed Chrome).** The browser blocks every accept and dismiss except the two named in `DECIDE`, with exactly the expected content.
- Dry run first: 40/40, nothing sent. The run before it failed check 25: a form submitted other than by its disabled button would have sent an accept for a Do-not-contact contact. Fixed (the submit handler checks again).
- Real run: **57/57**. Dismiss #6: one request, DISMISSED by Manager with the reason "Test approved by the owner: the Corporate Office Address conflict was already decided.", nothing else changed; same request again -> 409 "This suggestion has already been dismissed". Accept #2 (nothing changed on the form): one request with only the id, ACCEPTED, **follow-up #207** created on #50: RESEARCH_GAP, DRAFT, MEDIUM, "Research: Number of Stores", no assignee, no due time, origin ACCEPTED_SUGGESTION, source suggestion 2, created by Manager; same request again -> 409 "This suggestion has already been accepted". Every earlier suggestion and follow-up identical.
- SIM (ids that do not exist; UI logic only, NOT the server): all optional values on accept, an OPEN answer, hostile text, 409, 404, 500, unreachable, 400 field errors, slow save, contact marked Do not contact / gone / uncheckable, decided elsewhere, company change. SALES sees both buttons and the form (nothing sent).

**Regressions:** `company-suggestions-ui` 43/43 (updated: it now expects the buttons, blocks both decisions, and tests the settled note with a stand-in since #6 is no longer waiting), `followup-detail-ui` 29/29 (28/29 first: it expected every origin to be "Manual"; updated), `followups-list-ui` 44/44, `followups-badge-ui` 24/24, `company-profile-ui` 39/39, `company-detail-ui` 20/20, `company-sections-ui` 32/32 with `READ_ONLY=yes`. Older ADMIN slots used the MANAGER login. `engagement-ui` NOT rerun (it creates temporary records and was not approved); the card's new re-read is covered by check 15. Lint and build pass.

**Not verified:** ADMIN; a real accept by SALES, with any optional value, or of a suggestion naming a contact (none exist); a real OPEN result.

**Proposed commit:** `feat(suggestions): bind accept and dismiss to notes-actions/suggestion`

## 2026-11-27: suggestions (notes-actions/suggestion/get_all, get) — status: BOUND (viewing only). ADMIN not verified

**Scope (one screen action, two reads):** a "Suggestions" card on the company page: totals per state, filters (state, type, text), 8 per page, each with title, type, priority, verification status, reason, missing information, confidence, source and run. "Show the evidence it cites" reads that suggestion and lists the cited entries. Accept and dismiss are not bound.

**Step 1, schema (49 paths):** `get_all`, `get?suggestion_id=` (adds `evidenceClaimIds`); `accept` and `dismiss` exist, not used.

**Step 4, backend (`docs/smoke/suggestion-read-curl.sh`, 46 cases, read-only):** 401, 405, 400 bad parameters and past-the-end page, 404 unknown or deleted company or suggestion, filters, sort, search, SALES reads. All 38 suggestions: `get` equals the list row, every cited entry is in the company's evidence, counts match. **Bugs: an empty `company_id` returns every company's suggestions; `filter_key=companyId` with a bad or no value is a 500 with raw text; a suggestion to decide a conflict stays waiting after the conflict is resolved.**

**Step 6, UI (`docs/smoke/company-suggestions-ui-smoke.cjs`, own dev server on 5174, installed Chrome): 42 of 42 on the final code** (40 of 40 before the settled-conflict note was added).
- REAL (#50, #105, #14): reads, totals, every row against the server, paging, filters, search, cited evidence against `get` and the evidence list, the settled note on the one decided conflict and not on the four open ones, re-read on change, 375px, other company, none, not found, invalid link, SALES, no write sent.
- SIM (stand-in; UI logic only): other types, accepted and dismissed ones (no real ones exist), hostile and long text, unknown values, failed and unreachable reads, unlisted cited entry, conflicts unavailable, several pages, one failed page.

**Regressions:** `company-sections-ui` 32/32 with `READ_ONLY=yes`, `company-profile-ui` 39/39, `company-detail-ui` 20/20. Lint and build pass. No data created or changed.

**Proposed commit:** `feat(suggestions): bind the company suggestions to notes-actions/suggestion/get_all and get`

## 2026-11-27: GET research/gap/get_all/ — status: BOUND (the research gaps card, read-only). ADMIN not verified

**Scope:** a "Research gaps" card on the company page, under the research runs: open and closed totals, a count of research fields with and without a value (from the profile), filters (status, reason, text), 8 gaps per page, each with its field, reason, text, suggested next step, run, and the evidence entry that answered it. An open gap on a field that already has a value is marked.

**Step 1, schema (49 paths):** `GET research/gap/get_all/` with company_id, field_key, status, reason, search_key, dates and paging.

**Step 4, backend (`docs/smoke/research-gap-curl.sh`, 37 cases, read-only):** 401, 405, 400 bad parameters and past-the-end page, 404 unknown or deleted company, filters, sort, search, SALES reads. On #50, #105, #109, #122 and #123 the profile's open gaps equal the list's open rows. **Bugs: an empty `company_id` returns every company's gaps; `filter_key=companyId` with a bad or no value is a 500 with raw text.**

**Step 6, UI (`docs/smoke/company-gaps-ui-smoke.cjs`, own dev server on 5174, installed Chrome): 36 of 36 on the final code.**
- REAL (#50, #105, #14): totals, field summary, order, paging, reasons and counts, every row against the server, company-level gaps, filters, search, resolved gaps, "Field has a value" marks, re-read on change, 375px, other company, none, not found, invalid link, SALES, no write sent.
- SIM (stand-in; UI logic only): hostile text, unknown reason and status, long words, several server pages, one failed page, read failure with retry, profile failure, unreachable.
- Earlier runs: 34/35 (a test check searched hidden markup; fixed). The next printed 35/35 but the browser hung on close; the suite now stops waiting after 15 s.
- The screenshot showed gaps on fields that have values (4 on #50), so the mark and its check were added before the final run.

**Regressions:** `company-sections-ui` 32/32 with `READ_ONLY=yes`, `research-ui` 36/36. Lint and build pass. No data created or changed.

**Proposed commit:** `feat(research): bind the research gaps card to research/gap/get_all`

## 2026-11-27: evidence conflicts (evidence/conflict/get_all, resolve) — status: BOUND. One real decision. ADMIN not verified

**Scope (one screen action, two endpoints):** the company page's evidence card lists the conflicts with each competing value and its source. A manager or admin can choose a value or leave the conflict unresolved, with a required reason. SALES sees them without the button. Decided conflicts are listed separately.

**Approval:** the owner approved deciding ONE conflict: #1 on #50 (Corporate Office Address), the fuller value.

**Step 1, schema (49 paths):** `GET conflict/get_all/` (company_id, field_key, status, paging); `PUT conflict/resolve/` `{conflict_id, claim_id?, accept_as_unresolved?, note}`; MANAGER or ADMIN; 409 for a decided conflict.

**Step 4, backend (`docs/smoke/evidence-conflict-curl.sh`, 58 cases; no existing conflict is ever named in a resolve):**
- List: 401, 405, 400 bad parameters and past-the-end page, 404 unknown or deleted company, filters, sort, SALES reads. **Bugs: an empty `company_id` returns every company's conflicts; `filter_key=companyId&filter_value=abc` is a 500 with raw text.**
- Resolve: 401, 405, SALES 403, 400 missing or bad parts, note empty/blank/over 5,000, both or neither choice, 404 unknown. **Quirk: it reads the parameters from the address with no body** (seen with a conflict that does not exist: 404, not 400).
- Companies, claims and conflicts identical before and after.

**Step 6, UI (`docs/smoke/conflict-ui-smoke.cjs`, own dev server on 5174, installed Chrome):**
- Dry run, every decision blocked: 35/36 (the miss: the test looked before validation had finished; test fixed).
- Real run with `DECIDE=1:140`: **48/49**. Three same-instant clicks sent one request; conflict #1 is RESOLVED with claim 140 by the Manager; the profile field has the value and no conflict mark without a reload; no other conflict, claim, profile field or company changed; sending the same decision again is a 409 that changes nothing. The one failure was the end-of-run comparison: the owner created company #122 while the test ran. The check now compares only records that existed before.
- Rerun, every decision blocked, final code: **36/36**. One earlier rerun stopped half way because the backend was down for a moment (connection refused, 18:53 UTC).
- SIM (stand-in answers only; UI logic): leave unresolved (body has no claim id), 409, 404, 403, field errors, 500 and unreachable ("may already be saved", no second send), unlisted values, hostile text, unknown status, none, load failure.

**Regressions:** `company-sections-ui` 32/32 with `READ_ONLY=yes` (checks 15 to 17, which write to temporary companies, skipped), `company-profile-ui` 39/39. Lint and build pass.

**Not verified:** ADMIN; "leave unresolved" against the real server (so what it does to the profile is unknown); a claim from another conflict; conflicts with restricted values.

**Proposed commit:** `feat(evidence): bind conflicts to evidence/conflict/get_all and resolve`

## 2026-11-27: GET evidence/claim/get_all/ — status: BOUND (the company page completed, no sample content left)

**Request:** finish the remaining sample sections of the company page, and explain the unfilled research. **Owner's choices:** show real fields even when empty; one more research run plus a backend report; temporary test records.

**What each section reads now**
| Section | Source | On #50 today |
|---|---|---|
| Score tiles | profile (4 derived fields) | "Not scored yet" |
| AI opportunity brief | profile (4 fields) | Unknown, says so |
| Opportunity scoring and recommended action | profile (9 scores, 6 actions); the sample "Score / edit scores" link removed | Unknown, says so |
| Evidence, confidence and compliance | **evidence/claim/get_all** (new) | 66 entries, 5 fields in conflict |
| Entity relationships and duplicate checks | company record and the profile's company gaps | type, identity 65%, 2 open questions; no duplicate check exists |
| Research source coverage | counted from the same claims | 3 of 16 source types |

**Run #2 on #50:** one request, same override reason; about 40 s, $0.186334. No new research field; 5 filled fields became open conflicts (19 -> 14). Other companies, contacts, follow-ups and notes unchanged. Report: `docs/research-gaps-report.md` (also uses the owner's own runs on #105 and #109, read only).

**Step 4, backend (`docs/smoke/evidence-claim-curl.sh`):** 401, 405, 400/404 bad, unknown or deleted company, paging, sort, filters, conflict set, restricted (MANAGER 200, SALES 403), SALES reads; replaced and emptied values on temporary #106; existing companies, claims and conflicts identical. **Bugs:** empty `company_id` returns all claims; bad generic filter is a 500.

**Step 6, UI (`docs/smoke/company-sections-ui-smoke.cjs`): 37 of 37.** REAL on #50 compared with the API (totals, newest entries, each entry's fields and link, filters, replaced, conflicts, coverage counts, entity card, shared requests, 375px), temporary companies (104 entries over two pages, empty, profile edit and clear appear without reload), missing and invalid company, SALES. SIM: hostile and unknown data, evidence or profile failing, unreachable.

**Regressions:** `company-profile-ui` 39/39, `company-detail-ui` 20/20, `company-contacts-ui` 24/24, `research-ui` 36/36, `profile-clear-ui` 33/33, `profile-edit-ui` 44/44 with KEEP=no (first 43/44: its "buttons wait while checking" step still waited for a visible button, which has been hidden until the header loads since the earlier nesting fix; the test now waits for it to exist). NOT rerun: `engagement-ui`, `companies-list-ui`, `company-delete-ui`, `company-detail-real` (they create or delete data outside this approval, or were already outdated); their selectors were updated and syntax-checked. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN; restricted evidence on screen (never requested); resolving a conflict (not bound).

**Proposed commits:** `feat(research): bind research runs to research/run/get_all, get and create` then `feat(companies): replace the company page samples with server data` (the two share files; they may be committed together).

## 2026-11-27: research runs (research/run/get_all, get, create) — status: BOUND. One real, paid run. ADMIN not verified

**Scope (one screen action, three endpoints, chosen by the owner):** a "Research runs" card on the company page shows the latest run (status, why it ended, identity confidence, searches, estimated cost, every step), follows an active run every 5 seconds, and offers "Start research" behind a cost warning with an optional "continue past the identity check" reason. `research/run/cancel` is NOT bound.

**Approval:** the owner enabled the research provider and approved ONE run on #50 TanshuVaidik, continuing past the identity check with the reason "Test run approved by the owner". (Earlier the same day `create` answered 409 "the research provider is not enabled".)

**Step 1, schema (49 paths):** `POST research/run/create/` `{company_id, identity_override_reason?}`; creator, sales owner, MANAGER, ADMIN; 409 for an active run, provider off or daily limit. `get`, `get_all`.

**Step 4, backend (`docs/smoke/research-run-curl.sh`, never sends a real company id to create):**
- List: 401, 405, SALES reads, 404 unknown or deleted company, 400 bad parameters and past-the-end page. **Bug: `filter_key=companyId&filter_value=abc` is a 500 with raw text.**
- Get: 401, 405, 400 missing or bad id, 404 unknown or huge; after the run, MANAGER and SALES read it.
- Create refusals: 401, 405, 400 missing or bad parts and a reason over 1,000 characters, 404 never-existing company (also as SALES). Run count unchanged.

**Real run, started from the screen** (a one-off script outside the repo that refused if any run existed and let one create through): one request `{"company_id":50,"identity_override_reason":"Test run approved by the owner"}`, 201, run #1. The screen showed Waiting to start, Running with the 11 steps advancing, then finished after about 40 seconds; 8 checks, none after it ended. Cost estimate $0.214292, 21 of 80 searches. Saved on #50: identity confidence 65, 40 UNVERIFIED claims, 20 gaps, 5 suggestions. Every other company and profile, and all contacts, follow-ups and notes, identical to before.

**Found on real data and fixed:** "Finished: goals met" overstated a run with identity at 65 (now "Finished", the server's reason below it, capitalised); "1 searches" is now "1 search".

**Step 6, UI (`docs/smoke/research-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome; every create blocked in the browser): 36 of 36 on the final code.**
- REAL: no-run company; confirmation sends nothing; reason rules; run #1 equals the server; the profile shows all 20 filled values (19 found by the research, marked Unverified, plus Sales Owner) and the gaps; not-found and invalid links; Refresh; SALES disabled on a foreign company, enabled on an owned one; no run created.
- SIM (stand-in; UI logic only): start and follow to the end, a failed check, one create for same-instant clicks, leaving stops following, 409, 403, field error, 500 and unreachable ("may already have started", no second start), unknown status and values, load error, 375px.

**First screen run** stopped on a test mistake (reopening the same address does not remount); fixed and rerun.

**Regressions:** `company-profile-ui` 39/39, `company-detail-ui` 20/20 (SALES now makes three company reads), `company-contacts-ui` 24/24; profile Edit permissions for MANAGER and SALES checked with writes blocked. NOT rerun because they create data not approved this turn: `engagement-ui` (its notice wording was updated), `profile-edit-ui`, `profile-clear-ui`. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN; a real 403 or active-run 409 on create (both would risk a second paid run); real FAILED, CANCELLED or budget stops.

**Limits:** no stop button; only the latest run is shown; the header's identity confidence updates after a page reload.

**Proposed commit:** `feat(research): bind research runs to research/run/get_all, get and create`

## 2026-11-27: suggestions (notes-actions/suggestion/*) — status: BLOCKED, nothing bound

**Schema (49 paths):** `suggestion/get_all|get|accept|dismiss`; "Suggestions cannot be created or edited over HTTP". `accept` creates a follow-up; `dismiss` needs a reason; one decision each.

**Data read (MANAGER, read-only):** suggestions 0, research runs 0, research gaps 0, conflicts 0, evidence claims 6 (all on #48).

**Attempt to produce data:** the owner chose "Run AI research once", on #50 TanshuVaidik, continuing past the identity check. One `POST research/run/create/` `{company_id: 50, identity_override_reason: "Test run approved by the owner"}` answered **409 "Research cannot start now: the research provider is not enabled"**. Not retried. Afterwards: 0 runs; companies, profiles, contacts, follow-ups and notes identical to the state saved before the attempt; suggestions and gaps still 0, claims still 6.

**Nothing was built:** no screen change and no stand-in; `research/run/create` is not bound.

**Needed from the backend owner:** enable the research provider, or add suggestions on a test company.

## 2026-11-27: DELETE notes-actions/note/delete/ — status: BOUND (Delete on one's own notes, a soft delete). WRITES DATA, not reversible. ADMIN not verified

**Scope:** the signed-in user's own notes in the contact page's timeline get "Delete". A confirmation opens under the note; only "Yes, delete" sends the request. The history is then read again with the same filter and page, with "Note deleted.". While the confirmation is open the filters, pages, "Add note" and other note buttons are held.

**Test data:** the owner chose "Temporary only". Companies #96 to #104 (with contacts, follow-ups, notes) created and deleted: #96, #97 backend; #98, #99 the new screen test; #100 to #104 the reruns. Only notes created by the tests were deleted.

**Step 1, schema (49 paths):** `DELETE /api/v1/notes-actions/note/delete/?note_id=`; "soft delete; the row stays for audit. Only its author (403 otherwise). A note that still has replies cannot be deleted (409)".

**Step 4, backend (`docs/smoke/note-delete-curl.sh`, MANAGER and SALES):**
- 401; GET/POST/PUT/PATCH 405; 400 missing, empty, `abc`, `0`, negative, decimal, injection text, wrong name; 404 never-existing, huge, note of a deleted company; the probe note survived all of them.
- 403 "Only the author can change a note" both ways; SALES deletes their own.
- 409 "This note has replies; remove them first" (a non-author gets 403 first); deletable once each reply's author removed it.
- Afterwards: get, update and a second delete 404; reply 400; gone from history and list; the engagement summary falls back.
- A deleted contact's note can be deleted. **Quirks:** `note_id` in a JSON body works; a repeated parameter takes the last.
- Pre-existing companies, contacts, follow-ups, notes and histories identical.

**Step 6, UI (`docs/smoke/note-delete-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 29 of 29.**
- REAL: button only on own notes; confirmation sends nothing; held controls; Keep it and Escape; one DELETE with the right address; page 2 falling back; list and order; engagement summary; filter and order kept; replies; reload; empty state; other open forms; contact switch; note or company deleted meanwhile; SALES.
- SIM (stand-in; UI logic only): 403, 500, unreachable, same-instant clicks send one request, 375px.

**Regressions:** `note-update-ui` 35/35, `note-create-ui` 31/31 (one expectation updated for the new help wording), `timeline-ui` 35/35, `contact-detail-ui` 27/27. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN.

**Limits:** the history does not say a note has replies, so that is learnt only after "Yes, delete"; the app cannot write replies, and shows a reply in a contact's timeline only if that reply is linked to the contact, so the reply blocking a delete may not be visible there.

**For the backend owner:** the body and repeated-parameter quirks.

**Proposed commit:** `feat(notes): bind Delete note to notes-actions/note/delete/`

## 2026-11-27: PUT notes-actions/note/update/ — status: BOUND (Edit on one's own notes). WRITES DATA. ADMIN not verified

**Scope:** in the contact page's timeline, the signed-in user's own notes (replies included) get "Edit". The entry turns into the note form, prefilled; only what changed is sent; the saved entry is updated in place with "Note updated.". While a note is open the filters, pages, "Add note" and other Edit buttons are held. Not offered: moving the note, links to follow-ups or evidence, VERIFIED, deleting.

**Test data:** the owner chose "Temporary only". Companies #89 to #95 (with contacts, follow-ups, notes) created and deleted: #89, #90 backend; #91, #92 the new screen test; #93 to #95 the reruns.

**Step 1, schema (49 paths):** `PUT /api/v1/notes-actions/note/update/` `UpdateNote`; "Only its author (403 for anyone else, admins included). Send only what changes"; body, type and status cannot be cleared.

**Step 4, backend (`docs/smoke/note-update-curl.sh`, MANAGER and SALES):**
- 401; POST/PATCH/GET/DELETE 405; 400 missing or bad `note_id`, list body, broken JSON, nothing to change; 404 never-existing, huge, deleted note, deleted company.
- 403 "Only the author can change a note" both ways (SALES on MANAGER's, MANAGER on SALES'); SALES edits their own on a MANAGER's company.
- Content and type rules as create; status CONFLICTING and back 200, VERIFIED 409, others 400; a request with one bad field changes nothing; untouched fields stay.
- Extra keys (company, parent, author, date) ignored; contact removable with null; other company's contact 409; a reply editable; a deleted contact's note editable; identical text accepted and moves `updatedAt`; history order unchanged.
- **Quirk:** parameters in the address with no body also change the note (case 46).
- Pre-existing companies, contacts, follow-ups, notes and histories identical.

**Step 6, UI (`docs/smoke/note-update-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 35 of 35.**
- REAL: Edit only on own notes; prefill; Save disabled until changed; held controls; cancel; blank and over-long refused; one PUT with only the changes (text, type, status separately); multi-line markup; reply; page 2; reload; engagement summary; note or company deleted meanwhile with reload; SALES.
- SIM (stand-in; UI logic only): field error, 403, 500, unreachable, same-instant clicks send one request, 375px, a VERIFIED note and an unrecognised type.

**Regressions:** `note-create-ui` 31/31 (one expectation updated for the new help wording), `timeline-ui` 35/35, `contact-detail-ui` 27/27. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN; a real VERIFIED note (needs a verified claim).

**Limits:** the form is filled from the history as loaded (no version check on the server, so a change made elsewhere in between is overwritten for the fields edited here); the history shows no "edited" mark.

**For the backend owner:** address-only edits are accepted; no update time in history entries; no version check.

**Proposed commit:** `feat(notes): bind Edit note to notes-actions/note/update/`

## 2026-11-27: POST notes-actions/note/create/ — status: BOUND ("Add note" on the contact page). WRITES DATA. ADMIN not verified

**Scope:** the contact page's timeline card gets "Add note": type (8, default General), text up to 5,000 characters, optional "contradicts something we already know" (Conflicting). The note belongs to the contact and its company. After saving, the timeline shows all activity, newest first, with the new note on top. Not offered: replies, linking a follow-up or evidence, company-only notes, VERIFIED. `note/update` and `note/delete` are NOT bound.

**Test data:** the owner chose "Temporary only". Companies #81 to #88 (with contacts, follow-ups, notes) created and deleted: #81 to #83 backend; #84 to #87 two screen runs; #88 the timeline rerun.

**Step 1, schema (49 paths):** `POST /api/v1/notes-actions/note/create/` `CreateNote`; "kept apart from public research"; VERIFIED refused without a verified claim; author is the signed-in user.

**Step 4, backend (`docs/smoke/note-create-curl.sh`, MANAGER and SALES):**
- 401; GET/PUT/PATCH/DELETE 405; 400 missing parts, bad ids, list body, broken JSON; 404 never-existing, huge or deleted company (before and after the cleanup).
- Content: missing, null, empty, blank, list, object, boolean, null character, 5,001: 400. A number is stored as "5"; trimmed; lines, markup, Unicode kept; 5,000 characters including 5,000 emoji accepted.
- Type: 8 values and default GENERAL; unknown, lower case, null, empty 400. Status: USER_PROVIDED, CONFLICTING 201; VERIFIED 409; INFERRED, UNVERIFIED, null, empty 400.
- Links: no contact (company note) 201; contact of another company 409; deleted or unknown contact 400; Do-not-contact contact 201; same company follow-up 201, other 409, unknown 400; unknown claim or parent 400.
- Injected author/id/date keys ignored; identical notes accepted twice; ids as text and form encoding accepted; SALES writes on a MANAGER's company.
- **Quirk:** parameters in the address with no body also create a note (case 59).
- Contact `updatedAt` unchanged. Pre-existing companies, contacts, follow-ups, notes and histories identical.

**Step 6, UI (`docs/smoke/note-create-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 31 of 31 on the final code.**
- REAL: form defaults; cancel; blank and over-long refused (emoji count as one); one POST with the right body and no query; server holds the exact text; markup stays text; objection plus Conflicting; view reset; 5,000 emoji; reload; the engagement summary shows the objection; Do-not-contact; contact switch; contact or company deleted while writing; SALES.
- SIM (stand-in; UI logic only): field errors, 403, 500 without raw text, unreachable with "may already be saved", repeated clicks, 375px.

**First run 30/31, a real flaw:** three clicks in the same instant sent three requests. Guarded in the form; rerun 31/31. Checked with every write answered by a stand-in: Add company and Add contact send one request for a normal double click and three for same-instant clicks (left as is).

**Regressions:** `timeline-ui` 35/35, `contact-detail-ui` 27/27. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN.

**For the backend owner:** a note can be created from the address alone (its text would then appear in request logs, although "the body is never logged"); numbers become text; no protection against identical notes.

**Proposed commit:** `feat(notes): bind Add note to notes-actions/note/create/`

## 2026-11-27: GET notes-actions/engagement/get/ — status: BOUND (the engagement summary on the company page, read-only). ADMIN not verified

**Scope:** a new "Engagement summary" card on the company page, above the profile: the server's 20 derived values in five groups, each with its source (a link when it is one follow-up, otherwise a count). Nothing can be written. A company with nothing recorded says so.

**Test data:** existing summaries were read first: only #26 and #27 had values, none from notes, samples or quotations. The owner chose "Temporary only". Companies #69 to #80 (with contacts, follow-ups, notes) created and deleted: #69, #70 backend; #71 to #79 three screen runs; #80 the timeline rerun.

**Step 1, schema (49 paths):** `GET /api/v1/notes-actions/engagement/get/?company_id=`; computed on every read from actions and notes, never stored.

**Step 4, backend (`docs/smoke/engagement-curl.sh`, MANAGER and SALES):**
- 401; POST/PUT/PATCH/DELETE 405; 400 missing, empty, `abc`, `0`, negative, decimal; 404 huge, never-existing, deleted; repeated parameter takes the last; other parameters ignored; SALES gets the identical answer.
- Derivation observed step by step (draft ignored; earliest due open follow-up; outreach needs a channel; `NOT_APPLICABLE` is no response; channel statuses; open meeting over done; sample, quotation and value; newest note or reply per type, falling back when deleted; contact deletion changes nothing).
- `profile/get` shows the same derived fields as empty.
- Pre-existing companies, contacts, follow-ups, notes and summaries identical.

**Step 6, UI (`docs/smoke/engagement-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 29 of 29 on the final code.**
- REAL: one request; all 20 values and sources equal the server (computed independently in the test); markup as text; long note; source link; nothing recorded; only an open follow-up; changes after finishing it; #26 and #27; no stale values while switching; not found and invalid; reads only; 375px; SALES.
- SIM (stand-in; UI logic only): unknown codes, wrong types, missing field, several sources, zeros without sources, 500 inside the card, unreachable.

**First run 26/28:** (a) the test expected 7 outreach attempts; the sample and quotation had no channel, so 5 is right (expectation fixed); (b) **an older page bug:** a stray `</div>` (since `83ba3c2`) left opportunity scoring, the profile, evidence and source coverage visible on a not-found company without the demo notice. Fixed in `company.html`, with new checks. Then 29/29; after the screenshot showed right-aligned note text, it was left-aligned and the suite rerun: 29/29.

**Regressions:** `company-contacts-ui` 24/24, `company-profile-ui` 39/39, `company-detail-ui` 20/20 after updating one outdated expectation (SALES makes two `company/get` calls since profile editing was added; it failed 19/20 before the update). `timeline-ui` 35/35 (it uses the moved long-text piece; throwaway #80, deleted). `npm run lint` and `npm run build` pass. Company edit and delete suites not rerun (they write data).

**Not verified:** ADMIN.

**For the backend owner:** profile fields for derived engagement stay empty; quotation value shape differs from the dictionary type; a sent sample counts as requested.

**Proposed commit:** `feat(companies): bind the engagement summary to notes-actions/engagement/get/`

## 2026-11-27: GET notes-actions/timeline/get_all/ — status: BOUND (the contact page's history, read-only). ADMIN not verified

**Scope:** the contact page's sample "Engagement timeline" is replaced by a live card: notes, follow-ups and suggestion decisions of that contact, a kind filter, newest or oldest first, 10 per page. Nothing can be written from it. The company-level use (`company_id`) is not on any screen. `engagement/get` and `note/*` are NOT bound.

**Test data:** before creating anything, existing data was read: 28 contacts, only follow-ups (14 entries on 7 contacts), no notes, no suggestions. The owner chose "Temporary only". Companies #64 to #68 (with contacts, follow-ups, notes) created and deleted. The first backend run stopped during setup on the script's own quoting (a multi-line reply broke its parsing; fixed with `print -r --`); #64 and #65 were deleted by its cleanup.

**Step 1, schema (49 paths):** `GET /api/v1/notes-actions/timeline/get_all/` with `company_id`, `contact_id`, `kind`, `sort_order`, `page_num`, `limit`, `from_date`, `to_date`.

**Step 4, backend (`docs/smoke/timeline-curl.sh`, MANAGER and SALES):**
- 401; POST/PUT/PATCH/DELETE 405; 400 with no id, `abc`, `0`, negative, decimal ids; 404 never-existing, huge, deleted company, deleted contact, contact of a deleted company; 400 for a contact of another company.
- Newest first; DONE placed at `completed_at`; cancelled included; deleted note and follow-up left out; company-only items only in the company history; a deleted contact's items stay in the company history.
- `kind` filters (upper case only, empty = all, other 400); `sort_order` asc/desc (other 400); paging 400 past the end, `page` ignored; `limit` 1 to 100; dates DD-MM-YY inclusive, ISO and impossible 400, from after to 400; unknown parameters ignored. SALES reads the same.
- Pre-existing companies, contacts, follow-ups, notes and histories identical.

**Step 6, UI (`docs/smoke/timeline-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 35 of 35.**
- REAL: one request with the right parameters; rows and order equal the server; notes (badge, reply, lines kept, markup as text, long note opens), follow-ups (status, overdue, facts, finished/added); paging; filters; order; empty states; contact switch; link to a follow-up; an existing contact; page 2 vanishing; contact deleted meanwhile; no writes sent; 375px; SALES.
- SIM (stand-in; UI logic only): suggestion decisions (the API cannot create one), unrecognised values and kinds, hostile text, 500 inside the card, unreachable, loading, a slow older answer.

**Found and fixed:** the screenshots showed the order dropdown's arrow over its text; padding fixed and checked on existing contact #16 at 1280 and 375px with every write blocked (0 attempted). The suite was not rerun after this style-only change.

**Regressions:** `contact-detail-ui` 27/27 (MANAGER used in its ADMIN slot). `npm run lint` and `npm run build` pass. The contact edit, create and delete suites were not rerun (they write data).

**Not verified:** ADMIN; real suggestion decisions.

**For the backend owner:** `actorName` is who added a follow-up, not who cancelled it.

**Proposed commit:** `feat(contacts): bind the contact history to notes-actions/timeline/get_all/`

## 2026-11-27: PUT profile/field/clear/ — status: BOUND ("Clear value" on the sales-owned profile fields). WRITES DATA. ADMIN not verified

**Scope:** in the editor of a sales-owned field that holds a value, a red-outlined "Clear value" opens a confirmation inside the card showing the stored value. Only "Yes, clear" sends the request. The card then reads "Unknown" with "The value was cleared.", and no longer counts as having information.

**Test data:** the owner chose "Throwaways only". Companies #51 to #59 created and deleted (#51 to #55 backend, #56 to #59 screen); the editing regression run created and deleted #60 to #63. The 17 companies and profiles that existed before each run are identical afterwards.

**Sign-in:** the Manager password used earlier that day answered 401 at the start of the work; the owner gave a new one in chat (not stored). ADMIN not tried with it.

**Step 1, schema (49 paths):** `PUT /api/v1/profile/field/clear/` `{company_id, field_key}`; "Empty a sales-owned profile field. A person records that the field is now empty: the history stays and the field shows no value. Same access rules as update. A field with no value is a 409." Response: the field.

**Step 4, backend (`docs/smoke/profile-field-clear-curl.sh`, MANAGER and SALES):**
- 401; POST/PATCH/GET/DELETE 405; 400 for missing, null or empty parts, bad `company_id`, long or non-text key, list body, broken JSON; 404 unknown key, never-existing, huge or deleted company.
- 403 research, derived and system fields; 409 Sales Owner (owner unchanged); 409 "This field has no value to clear" for a never-filled or already-cleared field.
- SALES: 403 on a foreign company (for a filled and for an empty field); 200 as creator and owner, owner only, creator only. MANAGER 200.
- Cleared field: `value` null, `verificationStatus` USER_PROVIDED, `claimCount` 1, confidence and lastVerifiedAt null, no gaps. History keeps the old value, superseded by an empty claim. The company's `updatedAt` does not move. Update with null is still 400.
- Extra body keys ignored; `company_id` as text accepted.
- **Quirk found:** with NO body, `?company_id=&field_key=` in the address also clears (200). This case (20b) was meant as a refusal; it emptied PO Status on throwaway #51, so case 30 ("clear a text field") then got 409. Text clearing is shown by cases 26 to 29 and 37. The script now aims 20b at its own field and labels it; the changed script was not rerun.

**Step 6, UI (`docs/smoke/profile-clear-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 33 of 33.**
- REAL: button only for filled fields; confirmation shows the stored value as text and sends nothing; Keep it and Escape keep the typed text; one PUT, no query string; card and count follow the server's answer; set again after clearing; 0, date and amount; "Only fields with information"; reload; cleared by someone else (409, reload button); company deleted meanwhile; 375px; SALES disabled on a foreign company, clears as creator and as owner; server 403.
- SIM (stand-in; UI logic only): 403, 500 without raw text, unreachable, double click sends one request.
- Layout of the three editor buttons checked on #48 at 1280, 1000 and 375px with every write blocked in the browser (0 attempted): all inside the card.

**Regressions:** `profile-edit-ui` 44/44 with `KEEP=no` (new switch: delete every throwaway), which now includes the disabled-button check; `company-profile-ui` 39/39. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN; draft fields.

**For the backend owner:** clear accepts its parameters from the address with no body; a cleared field reads as "user provided" with a claim but no value.

**Proposed commit:** `feat(profile): bind clearing sales-owned fields to profile/field/clear/`

## 2026-11-27: PUT profile/field/update/ — status: BOUND (Edit on the sales-owned profile fields). WRITES DATA. ADMIN not verified

**Scope:** on the company page, the nine sales-owned profile fields (Negotiation Status, Opportunity Stage, Value, Probability, Expected Order Date, PO Status, First Order Value, Repeat Order Potential, Customer Status) get an "Edit" button that opens a box inside the card. One field at a time. Sales Owner stays with the company's "Edit". `profile/field/clear` is NOT bound.

**Test data:** the owner chose "Throwaways, keep one". Companies #40 to #47 and #49 created and deleted. **#48 `SMOKE-1795764128 profile-edit-ui 3 KEEP` stays active** (creator Manager, owner Sales, six values). The 15 earlier companies and their profiles are identical (both runs).

**Step 1, schema (49 paths):** `PUT /api/v1/profile/field/update/` `{company_id, field_key, value}`; USER_PROVIDED claim per change; creator, sales owner, MANAGER or ADMIN; sales-owned fields only; Sales Owner 409; null refused. Response: the field as `profile/get` shows it.

**Step 4, backend (`docs/smoke/profile-field-update-curl.sh`, MANAGER and SALES):**
- 401; POST/PATCH/GET 405; 400 for missing or null parts, bad `company_id`, long or empty key, list body, broken JSON; 404 unknown key, never-existing, huge or deleted company.
- 403 research, derived and system fields; 409 Sales Owner; SALES 403 on a foreign company, 200 as creator and owner, owner only, creator only; MANAGER 200.
- TEXT trimmed, empty/blank/over 255/non-text 400. DECIMAL: number or numeric text, zero, negative, 9 decimals, 1e15 accepted and returned as text; text, separator, boolean, empty, list, object 400. NUMBER: JSON numbers including 101, -1, 50.5 accepted; numeric text, text, boolean 400. DATE: `2027-03-15` and `20270315` accepted; other forms and impossible days 400.
- Injected status/confidence/user keys ignored. Each call adds a claim, also with the same value; earlier ones are kept with `supersededById`. Claims of deleted companies are not listed.
- Case 31 (multi-line text) was broken by the script's own quoting on the first run (now fixed in the script); re-run on throwaway #45: 200, newlines, tab, markup and Unicode kept; `1e5` stored as `1E+5`, `+5` as `5`.
- NaN and Infinity deliberately not sent (a stored one could break reads).

**Step 6, UI (`docs/smoke/profile-edit-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 43 of 43.**
- REAL: buttons on exactly the nine fields; open, Cancel, Escape send nothing; one PUT with the right body; card shows the server's answer; unchanged and equivalent values cannot be saved; probability 0 to 100; amounts as text without losing digits; date; reload; markup stays text; 375px; company deleted while editing; SALES disabled on a foreign company, saves as creator and as owner; server 403.
- SIM (stand-in; UI logic only): 403, 400 without the field key, field error, 500 without raw text, unreachable, double click sends one request, slow and failed permission checks.

**Found and fixed:** the screenshots showed the disabled "Save" button blank. `.btn-brand` had no disabled colours, so every disabled blue button in the app was white on white (older bug). Fixed in `react-app.css`; checked on the profile and company edit forms (blue background, white label) with writes blocked in the browser. The suite now has a check for it (added after the 43/43 run; verified by that separate look, the suite was not rerun so as not to create more companies).

**Regressions:** `company-profile-ui` 39/39. `npm run lint` and `npm run build` pass.

**Screen's own rules (the server does not enforce them):** probability 0 to 100; amounts digits only, not negative; unchanged values are not sent.

**Not verified:** ADMIN; draft fields; choice or yes/no sales fields (none exist; no Edit button for other types).

**For the backend owner:** no range on probability, negative amounts accepted, no currency stored with amounts, a history entry for an unchanged value.

**Proposed commit:** `feat(profile): bind editing sales-owned fields to profile/field/update/`

## 2026-11-27: DELETE companies/company/delete/ — status: BOUND (Delete on the company page, a soft delete). WRITES DATA, not reversible. ADMIN not verified

**Scope:** the company page gets a red-outlined "Delete" next to "Edit", enabled for MANAGER and ADMIN (disabled with an explanation otherwise). It opens a confirmation that names the company, counts the contacts and follow-ups that will disappear with it (with the unfinished ones) and warns about Do-not-contact contacts. Only "Yes, delete" sends the request; then the Companies list opens with a one-time "Company deleted." note.

**Test data:** the owner chose "Throwaways only". Created and deleted: companies #29 to #39, with contacts #43 to #46 and follow-ups #45 to #51. All 15 companies, 28 contacts and 25 follow-ups that existed before are identical afterwards (compared in both runs).

**Step 1, schema (49 paths):** `DELETE /api/v1/companies/company/delete/?company_id=`; "Deactivate a company (soft delete; its notes, actions, contacts and evidence are kept). MANAGER or ADMIN only. A deactivated company and its contacts disappear from every read." Responses 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/company-delete-curl.sh`, MANAGER and SALES):**
- Probe first (one company, one follow-up): after the delete the follow-up is 404 and in no list.
- 401 no token / garbage; 400 missing, `abc`, `0`, negative, decimal, injection text; 404 huge and never-existing; 405 POST and GET. The target still read 200.
- SALES: 403 "You do not have permission to perform this action." for a foreign company, for one they created AND own, and for an id that does not exist.
- MANAGER: 200 `{"status":true,"message":"Company deleted"}`; second delete 404. Quirks: `company_id` in a JSON body works; a repeated parameter takes the last.
- A company with 2 contacts (one Do-not-contact) and 3 follow-ups: afterwards company get/update and `profile/get` 404; both contacts get/update/delete 404, company list filter 404, search finds none, new contact 404; all three follow-ups get/update/status/delete 404, in no list or search, company filter 404, `contact_id` filter 200 with zero, overall counts back to the earlier numbers, new follow-up 404.
- 409 was never produced.

**Step 6, UI (`docs/smoke/company-delete-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 32 of 32.**
- REAL: button and its state; one click sends nothing; counts and Do-not-contact warning match the throwaway's records and are asked for that company only; "Keep it"; one DELETE with only `company_id`, bearer, no body; list note once; sidebar badge 3 to 2; old company, contact and follow-up links say "not found"; searches find none; empty company; already deleted by someone else; SALES sees it disabled on their own company.
- SIM (stand-in; UI logic only, every delete request intercepted): 403, 500 without raw text, unreachable, double click sends one request, slow count disables "Yes", failed and malformed counts say "Could not check".
- Screenshots reviewed (desktop; phone width retaken on #26 with every DELETE blocked in the browser and closed with "Keep it", because the first one caught the sidebar mid-animation).

**Regressions:** `company-detail-ui` 20/20, `companies-list-ui` 21/21 (the MANAGER login filled the ADMIN slots). `company-edit-ui` NOT rerun: it edits existing records and this turn's approval covered throwaways only. `npm run lint` and `npm run build` pass.

**Not verified:** ADMIN (password rejected); a company that was merged; claims, conflicts or research gaps on a deleted company (none exist).

**For the backend owner:** the delete hides follow-ups (also unfinished ones) and Do-not-contact flags with no restore and no warning from the server; `company_id` is accepted in a JSON body.

**Proposed commit:** `feat(companies): bind Delete company to companies/company/delete/`

## 2026-11-26: GET dictionary/field/get_all/ — status: BOUND (the field schema screen, read-only). ADMIN not verified

**Scope:** `/schema` shows the server's field dictionary in place of the hard-coded list: every field grouped by the dictionary's group, with search (name or key), a group picker, an "owner" filter and "Show design notes". Read-only. `dictionary/field/get` is NOT bound (the list carries every property). No data was created or changed.

**Step 1, schema (49 paths):** `GET /api/v1/dictionary/field/get_all/`; parameters `page_num`, `limit` (1 to 100), `search_key` (key and label), `module`, `owner_type`, `dictionary_status` (deprecated left out by default), `sort_by`, `sort_order`, `filter_key`/`filter_value`, `from_date`/`to_date` (DD-MM-YY), `values`; 400, 401, 403, 404, 409.

**Step 4, backend (`docs/smoke/dictionary-field-curl.sh`, GET only plus one POST, MANAGER and SALES):** 401 (no token, garbage); 400 for a page past the end, `limit` 101/0/abc, `page_num` 0, unknown `module`/`owner_type`/`sort_order`/`sort_by`/`values`/`filter_key`, ISO `from_date`; POST 405; `page` is ignored; **`filter_key` alone returns nothing**, an unknown `filter_value` returns nothing. 146 fields (2 pages), unique ids and keys, 10 groups, all APPROVED version 1; owners RESEARCH 99, DERIVED 36, SALES 10, SYSTEM 1; 6 choice fields; 126 descriptions; identical for both roles.

**Step 6, UI (`docs/smoke/schema-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 29 of 29.**
- REAL: two requests with bearer; all 146 fields once, in dictionary order; number, label, key, owner, type, user-entry flag and choices equal the API; group counts; no "144" left; no Demo badge; verification choices as status badges; design notes off by default and exact when shown; search equals the server's `search_key`; owner filter equals `owner_type`; combined filters; filters send no request; reload and return; 375px; loading state; SALES sees the same.
- SIM (stand-in; UI logic only, NOT the server): 500 without raw text and recovery; a failing second page shows an error, never a partial list; unreachable; three pages; empty dictionary; hostile text; missing/unlisted values, Draft and Deprecated badges; sort order.
- Screenshots reviewed (desktop and 375px).

**Against the old hard-coded list:** same 10 groups and order; the server adds "Public Staff Contacts" and "Recent Trade Fairs" (146, was 144). The old Research / Team-CRM tag was guessed from the field name; the screen now shows the server's owner.

**Design decisions:** the whole dictionary is loaded once and filtered in the browser; "Export schema" is disabled (it never did anything; export is not part of this binding); the sidebar entry reads "Field Schema"; descriptions are internal design notes, so they are hidden behind a checkbox.

**Not verified:** ADMIN; real Draft or Deprecated fields (none exist). Other unbound screens (workflow, evidence review) still say "144-field".
**Backend note for the owner:** field descriptions contain internal notes (for example "see sign-off S-6", "may be redundant") and every role can read them.

**Changed:** new `src/api/dictionary.js`, `src/format/schema.js`, `src/components/SchemaPanel.jsx`, `docs/smoke/dictionary-field-curl.sh`, `docs/smoke/schema-ui-smoke.cjs`; `src/App.jsx` (panel; `schemaGroups` and `buildSchema` removed), `src/boundPages.js`, `src/page-content/schema.html`, `src/shell.js`, `src/styles/react-app.css`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0.
**Proposed commit:** `feat(schema): bind the field schema to dictionary/field/get_all/`

## 2026-11-26: DELETE companies/contact/delete/ — status: BOUND ("Delete" on the contact page, a soft delete) — WRITES DATA, NOT REVERSIBLE. ADMIN not verified

**Scope:** a red-outlined "Delete" on `/contact-detail?id=<n>` with a confirmation step; after a delete the app returns to the Contacts list with a one-time "Contact deleted." note. One related safety change: "Change status" on a follow-up now blocks scheduling when its contact has been deleted.

**Permission and data:** the owner chose "fresh throwaways only". Created and deleted: curl run contacts #29 to #36 and follow-up #40; UI run contacts #37 to #42 and follow-ups #41 to #44. **Every earlier contact (28) and follow-up (25) is identical afterwards** (checked by both runs).

**Step 1, schema (49 paths):** `DELETE /api/v1/companies/contact/delete/?contact_id=<n>`; 200 envelope; "Deactivate a contact (soft delete). Only the person who added it, a MANAGER or an ADMIN (403 otherwise)"; 400, 401, 403, 404, 409.

**Step 4, backend (`docs/smoke/contact-delete-curl.sh`, MANAGER and SALES):**
- Refused, with malformed ids built from a throwaway id: 401 (no token, garbage bearer); 400 (missing, `abc`, `0`, negative, `<n>.5`, `<n> OR 1=1`); 404 (20-digit, never existed); 405 (POST, GET). The target stayed readable.
- Permissions: SALES gets 403 "Only the person who created this record, a manager or an admin can do this" for a contact it did not add, **also when SALES owns the company**; SALES deletes its own (200); MANAGER deletes anyone's (200).
- Afterwards: get, update and a second delete are 404; the contact leaves the list and the company's count; **its email can be used again** in the same company.
- Quirks: `contact_id` in a JSON body also deletes; a repeated parameter takes the last.
- **A linked follow-up is not touched:** still open, still listed (also by `contact_id`), still counted, still carries `contactId` and `contactName`; editing its subject works, moving it to IN_PROGRESS works, removing the contact works; re-sending the same contact and creating a new follow-up for it are 400 "No active contact has this id".
- Read-only extra check: `action/count/?contact_id=` equals the list for 7 contacts and a missing id (0).

**Step 6, UI (`docs/smoke/contact-delete-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 32 of 32.**
- REAL: one click sends nothing; the confirmation names the contact and company; unfinished follow-ups counted (draft and open, not done; singular and plural); "Keep it"; exactly one DELETE with `contact_id`, bearer, no body; list note, gone from list and company card, old link says not found; the linked follow-up survives; "Open" is blocked for it ("Contact deleted"), "Cancelled" is not, editing it sends only the change; Do-not-contact warning; someone-else-deleted-first ("already gone"); SALES as company owner sees Edit enabled and Delete disabled; SALES deletes its own. Control: before the delete, "Open" was not blocked.
- SIM (delete requests intercepted; UI logic only, NOT the server): 403, 500 without raw text, unreachable, double click, count pending / 500 / malformed ("could not check", never "none").
- Regression: `contact-detail-ui` 27/27, `contacts-list-ui` 20/20 (empty-state checks skipped, data exists), plus a read-only check that the Do-not-contact block still shows on follow-up #19. `followup-status-ui` and `contact-edit-ui` NOT rerun (they write data).

**Accounts:** MANAGER and SALES only; the older suites' ADMIN slots were filled with the MANAGER login. The ADMIN password given earlier answers 401.

**Design decisions:** Delete is enabled for the creator, MANAGER and ADMIN (not the company owner, matching the server); two clicks; the confirmation counts unfinished linked follow-ups with one `action/count` call and waits for it; a Do-not-contact contact gets an extra warning; follow-ups are never cancelled automatically.

**Not verified:** ADMIN; whether the server itself would refuse scheduling a follow-up whose contact is deleted (only IN_PROGRESS was tried; the screen blocks "Open"); a lookup failure other than 404 in "Change status" still does not block, as before.
**Backend notes for the owner:** follow-ups of a deleted contact stay live and nothing in them says the contact is gone; deleting a Do-not-contact contact lets the same person be re-added without the flag; DELETE also reads a JSON body.

**Changed:** new `src/components/ContactDeleteConfirm.jsx`, `docs/smoke/contact-delete-curl.sh`, `docs/smoke/contact-delete-ui-smoke.cjs`; `src/api/contacts.js` (`deleteContact`), `src/api/actions.js` (`fetchActionCount` takes `contactId`), `src/auth/permissions.js` (`canDeleteContact`), `src/components/ContactDetail.jsx`, `src/components/ContactsPanel.jsx`, `src/components/FollowupStatusForm.jsx`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0.
**Proposed commit:** `feat(contacts): bind Delete contact to companies/contact/delete/`

## 2026-11-26: GET profile/get/ — status: BOUND (the company page's profile card, read-only). ADMIN not verified

**Scope:** the sample "Company intelligence & 144-field profile" card on `/company?id=<n>` is replaced by a live card: every field the server returns (146 today), grouped by the dictionary's group, with search, a group picker and "Only fields with information". Read-only; `profile/field/update` and `profile/field/clear` are NOT bound. The `schema` screen is NOT bound. No test data was created or changed.

**Step 1, schema (49 paths; new since the last binding: `research/run/cancel|create|get|get_all`):** `GET /api/v1/profile/get/?company_id=<n>`, required integer; 200 `Profile {companyId, companyName, companyGaps[], modules[{module, fields[]}]}`; 400, 401, 403, 404, 409. A field nobody researched has `verificationStatus: null`; a value resting only on RESTRICTED sources is withheld (`hasRestrictedEvidence: true`, value null); Sales Owner is served from the company's owner. `value` is "any JSON" in the schema. Gap reasons (from `research/gap/get_all`): UNKNOWN, AMBIGUOUS, RESTRICTED, CONFLICTING, UNAVAILABLE, BELOW_THRESHOLD, NEEDS_VERIFICATION.

**Step 4, backend (`docs/smoke/profile-get-curl.sh`, GET only, 17 cases + shape checks, MANAGER and SALES):** 401 (no token, garbage bearer); 400 for `company_id` missing / `abc` / `0` / `-1` / `1.5` / `1 OR 1=1`; 404 "Company not found" for the 20-digit id, a never-existing id and deactivated company 7; a repeated `company_id` takes the LAST; unknown parameters (`values`, `include_restricted`) are ignored; POST is 405. Companies 14, 23 and 26: 14 modules, 146 fields, no duplicate keys, every field has exactly the schema's 19 keys, **145 have status null and 1 (`internal.sales_owner`) is USER_PROVIDED**, no claims, conflicts, restricted values or gaps; MANAGER and SALES get identical bodies. The dictionary was empty on 2026-11-03 and is now loaded.

**Step 6, UI (`docs/smoke/company-profile-ui-smoke.cjs`, own dev server on 5174, headless installed Chrome): 39 of 39 passed on the first run.**
- REAL: one request per company with bearer; all 146 fields shown once, in 10 groups in dictionary order; label, value and status of every field equal the API; the counter "1 of 146 fields have information"; the sample profile is gone and the notice names what is real; search, group picker and the checkbox match the API and send no request; switching company reads its profile and resets the filters; reload; nothing sticks out at 375px; a missing company is quiet and an invalid link sends no request; "Try again" recovery; loading state; SALES sees the same.
- SIM (stand-in; proves UI logic, NOT the server, because the real data has no such values): 0 and false shown as "0" / "No"; lists, empty list, objects; only http(s) URLs and well-formed emails become links; country, enum, date, datetime; every status badge and an unrecognised one as "Unknown"; conflict, restricted/withheld, field and company gaps, draft field, missing group ("Other"); hostile text stays text; empty dictionary; 500 and unreachable; a late answer for the previous company is ignored; after a company save (the PUT answered by the stand-in, the server record verified unchanged) the profile is read again.
- Regression: `company-detail-ui` 20/20, `company-contacts-ui` 24/24 (both updated for the new notice wording). `company-edit-ui` NOT rerun (it writes data).

**Accounts:** the ADMIN password given earlier now answers 401, so every run used MANAGER and SALES (the older suites' ADMIN slots were filled with the MANAGER login). ADMIN is not verified for this endpoint.
**Tooling:** Playwright's downloaded browser is missing on this machine (its cache is empty), so the suites ran with `node -r ./docs/smoke/use-installed-chrome.cjs`. Nothing was downloaded.

**Design decisions:** grouped by `uiGroup` (the 10 groups the sample screen used), ordered by field definition id; an unresearched field reads "Unknown" with no badge (a badge appears whenever the server sends a status, and a value without one reads "Unknown"); the old tabs (Imported data, Entity resolution, ...) were removed because nothing in the API maps to them; "144-field" is no longer claimed in the card title (the count comes from the server); no edit control.

**Not verified:** real values other than Sales Owner (no research data exists); the real shape of list, object, date and restricted values; ADMIN.
**Backend notes for the owner:** the profile has no schema type for `value`; the dictionary now holds 146 fields while the UI and docs said 144.

**Changed:** new `src/api/profile.js`, `src/format/profile.js`, `src/components/CompanyProfileCard.jsx`, `src/components/ProfileFieldCard.jsx`, `docs/smoke/profile-get-curl.sh`, `docs/smoke/company-profile-ui-smoke.cjs`, `docs/smoke/use-installed-chrome.cjs`; `src/App.jsx` (panel; `buildCompanyProfile` removed), `src/page-content/company.html`, `src/api/companies.js` and `src/components/CompanyHeader.jsx` (the profile re-reads after a company save), `src/styles/react-app.css`, two older suites.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0.
**Proposed commit:** `feat(companies): bind the company profile to profile/get/`

## 2026-11-03: DELETE notes-actions/action/delete/ — status: BOUND ("Delete" on the follow-up detail, a soft delete) — WRITES DATA, NOT REVERSIBLE

**Scope:** a new red-outlined "Delete" button on `/followup-detail?id=<n>` with a confirmation step; after a delete the app returns to the Follow-ups list with a one-time "Follow-up deleted." note. There was no delete control anywhere before.

**Permission and data:** the owner chose "create fresh throwaway follow-ups and delete only those". Throwaways created and deleted: curl run #26 to #33 (#32 swept at the end), UI run #34 to #39 (#37 and #39 swept). **Every follow-up that existed before is unchanged** (25 before, 25 after, every field identical, checked by the UI suite). A deleted follow-up is stored (audit) but invisible everywhere; the throwaway ids are listed in `created-actions.txt` as throwaways.

**Step 1, schema:** `DELETE /api/v1/notes-actions/action/delete/?action_id=<n>` ("Deactivate an action (soft delete; the row stays for audit)"), required query parameter `action_id`; 200 (envelope only), 400, 401, 403, 404, 409.

**Step 4, backend (`docs/smoke/action-delete-curl.sh`, 22 cases + setup, creates its own throwaways):**
- 401 (no token, garbage bearer); 400 for `action_id` missing / `abc` / `0` / `-1` / `1.5` / `1 OR 1=1`; **404 "Action not found"** for `999999` and the 20-digit id, and for an ALREADY-deleted action (a second delete).
- **403 "Only the creator, the assignee, a manager or an admin can change an action"** for SALES on a follow-up ADMIN made (unassigned) and one a MANAGER made; both stayed readable. Allowed (200): the creator and assignee (SALES), the ASSIGNEE who did not create it (SALES), a MANAGER who neither made nor holds it, an ADMIN. **Any status can be deleted:** draft, open (also overdue), in progress, done.
- **Success is `200 {"status": true, "message": "Action deleted"}` with no data.** Afterwards: `get` is 404; `update` and `update_status` on it are 404; it is gone from `get_all` and `count` (the total fell by exactly the number deleted, and so did the per-status, per-company and per-assignee counts: for SALES' "assigned to me" the open count fell by the deleted open ones).
- **QUIRK (flagged by my script as an unexpected success; report it): a DELETE with `{"action_id": n}` in a JSON BODY and NO query string also deletes** (it deleted my throwaway #26). The documented form is the query parameter and the screen only uses that.

**Step 6, UI (`docs/smoke/followup-delete-ui-smoke.cjs`, own dev server on 5174): 21 of 21 passed.**
- REAL: the button is enabled for ADMIN; **clicking "Delete" sends NOTHING**: it opens a confirmation naming the follow-up and its status, saying it disappears from the list and the sidebar count and cannot be brought back from here, and Edit / Change status / Delete are disabled meanwhile; "Keep it" closes it with no request and the follow-up is still readable. **"Yes, delete"** sends ONE DELETE to `action/delete/?action_id=<id>` with a bearer and NO body; it lands on the list with "Follow-up deleted." and the follow-up is gone; **the sidebar badge went down by one** for ADMIN (open and held by ADMIN) and for SALES (the assignee); a reload drops the note; the deleted follow-up's own link now says "not found" with no red alert. SALES on a follow-up made by ADMIN and held by nobody sees "Delete" DISABLED with the reason; SALES (assignee) deletes one; a MANAGER deletes a DONE one (the confirmation shows "Done").
- REAL race: someone else deletes the follow-up while the confirmation is open: the server answers 404 and the confirmation says it is already gone (a yellow note, not a red error), offers "Back to follow-ups" and disables "Yes, delete".
- SIM (stand-in; proves UI logic, NOT the server): a 403 message in the confirmation (it stays open, the page is intact); a 500 (generic, raw text never shown, the button works again); an unreachable server; a double click sends ONE request ("Deleting…", both buttons disabled); after errors "Keep it" still closes it and the real follow-up was never deleted.
- **Every one of the 25 pre-existing follow-ups is identical afterwards; console never printed a password or token.** (My first run's output line printed the request's Authorization header value in a check detail. It was a 30-minute access token in this session's terminal only, never saved; the test now prints only whether a bearer was sent.)
- Regression: `followup-detail-ui` 29/29 (it now expects three enabled buttons, Change status, Edit and Delete), `followups-list-ui` 44/44, `followups-badge-ui` 24/24.

**Design decisions:** a delete needs TWO deliberate clicks (Delete, then "Yes, delete"); the confirmation names the follow-up and its status; the same permission rule as the other follow-up changes decides whether the button is enabled (the server stays the real control); after a delete the app goes to the list (the page it was on no longer exists) with a note, and the badge is told to refresh.

**Not verified:** a real 403 through the screen (stand-in only; curl proved the real 403); deleting a follow-up that the company/contact pages count (those pages show no follow-ups yet); the phone layout of the confirmation; restoring a deleted follow-up (the API has no way).
**Backend notes for the owner:** `action_id` is also accepted in a JSON body on DELETE; there is no way to see or restore a deleted action.

**Changed:** new `src/components/FollowupDeleteConfirm.jsx`, `docs/smoke/action-delete-curl.sh`, `docs/smoke/followup-delete-ui-smoke.cjs`; `src/api/actions.js` (`deleteAction`), `src/components/FollowupDetail.jsx` (Delete button and confirmation), `src/components/FollowupsPanel.jsx` ("Follow-up deleted." note with its own id), `docs/smoke/followup-detail-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): bind Delete follow-up to notes-actions/action/delete/`

## 2026-11-03: PUT notes-actions/action/update/ — status: BOUND ("Edit" on the follow-up detail) — WRITES DATA, RESTORED

**Scope:** the "Edit" button on `/followup-detail?id=<n>`; the form opens above the cards. The status still changes only through "Change status", and the company cannot change. Owner's choice: edit my leftovers #10 to #22 and RESTORE them. Edited by the tests: #11, #13, #15 (and #12 only opened). Never touched: #1 to #9 and #23 to #25.

**Step 1, schema:** `PUT /api/v1/notes-actions/action/update/`, body `action_id` (required) plus any of `title`, `action_type`, `priority`, `channel`, `contact_id`, `subject`, `message`, `due_at`, `assigned_to_id`, `outcome`, `response_sentiment`, `outcome_note`, `quotation_value`, `quotation_currency`. "Send only what changes; null clears (where it may be empty); the title, type and priority cannot be cleared; the status changes only through update_status; the company cannot change." 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/action-update-curl.sh`, 62 cases, snapshot first + restore on exit):**
- 401; 400 for `{}` and a missing `action_id`, `action_id` 0 / `abc`; 404 "Action not found"; **an update with only `action_id` is a 400 "Provide at least one field to change"**; body not JSON / a list; title empty / null / spaces / 256 chars; `action_type` and `priority` bad or null (never clearable); bad channel, outcome, sentiment; subject 501, message 10001, note 5001; `due_at` not a date; `assigned_to_id` 0 / `abc` / unknown ("An action can only be assigned to an active user"); `contact_id` unknown ("No active contact has this id").
- **409 rules (readable messages):** a contact of ANOTHER company ("The contact must belong to the same company as the action"); a quotation value or currency on a non-quotation ("belong only to a SEND_QUOTATION action"); **changing the type AWAY from SEND_QUOTATION while a quotation is stored**; a quotation value without a currency (also when only the currency is cleared); a DONE follow-up losing its outcome ("A finished action needs an outcome"); an open, in-progress or done follow-up losing its assignee.
- **BACKEND BUG (report it): clearing `due_at` on an OPEN or IN_PROGRESS follow-up is an HTTP 500 "Server Error"** (generic text, nothing leaked). Clearing it on a DONE and on a CANCELLED follow-up works (both restored). The screen therefore never sends that and requires a due time while the follow-up is open.
- **403 "Only the creator, the assignee, a manager or an admin can change an action"** for SALES on follow-ups SALES neither made nor holds; 200 for the assignee (SALES on a follow-up ADMIN made), for the creator (SALES on one ADMIN holds) and for a MANAGER on any.
- **What an edit does:** it works on EVERY status (done and cancelled too); partial edits leave the rest alone; `null` clears subject, message, contact, outcome and sentiment; `""` also clears subject and message; clearing the CHANNEL makes the server re-derive it from the type; changing the TYPE does not change the channel; outcome, sentiment and note can be set on a follow-up that is not done; the same values again answer 200; a past due time on an in-progress follow-up is accepted; injected `status`, `company_id`, `created_by_id`, `origin` are ignored; **a live follow-up can be switched to a contact marked Do not contact** (the screen blocks that).
- **Slip (same lesson):** `title: 5` (a number) answered 200 and became "5"; flagged by the script, undone by the restore.
- **Restore:** #11, #12, #13, #15, #17, #22 were put back and each compared with its snapshot: identical except `updatedAt`.

**Step 6, UI (`docs/smoke/followup-edit-ui-smoke.cjs`, own dev server on 5174): 45 of 45 passed on the final run** (two earlier runs stopped on real flaws, below; each time the `finally` restored everything and the untouched follow-ups were verified unchanged).
- REAL, who can edit: SALES on a follow-up ADMIN made and holds: "Edit" DISABLED with the reason; SALES on its own: enabled; a MANAGER may edit one made and held by ADMIN; while a form is open, "Edit" and "Change status" are both disabled.
- REAL, the form: prefilled with exactly what the server holds (title, type, channel, priority, contact, due time to the minute, subject, message), the company and status shown as text, no Outcome section unless DONE, no Quotation box unless the type is "Send quotation"; Save disabled until something changes (typing the original back disables it again); Cancel sends nothing.
- REAL, refused on the screen with NO request (a net aborted any update): a blank title, a spaces-only title, title 256, subject 501, message 10001, **the due time cleared on an in-progress follow-up (the server would crash)**, the outcome removed from a DONE one, a note of 5001, a quotation value without a currency or a currency without a value, 3 decimals, currency `US`.
- REAL edits: **one field** (message): ONE PUT with a bearer and exactly `{action_id, message}`; "Follow-up updated." shows; the server changed ONLY that field; a reload drops the note. **Many fields** (title, subject, priority, channel, due time, contact cleared, type): exactly those, trimmed, explicit-UTC `due_at`, `contact_id` null; the page shows what the server stored. **Clearing** subject, message and channel sends null for each; the server cleared subject and message and re-derived the channel. **Quotation** on a CANCELLED follow-up: value and lower-case currency send `"99.5"` and `"GBP"`; changing the type away sends `quotation_value` and `quotation_currency` null together with the new type (a warning says the quotation will be removed) so the server accepts it. **DONE:** outcome, response and note edit; the status and completed time stay.
- REAL Do-not-contact: switching a live follow-up to a flagged contact (option labelled "(Do not contact)") shows a red block and DISABLES Save; choosing the original again removes it; a follow-up that ALREADY has such a contact shows only a warning.
- SIM (stand-in; proves UI logic, NOT the server): 400 field errors beside their fields; a 400 about a field not on screen shows the server's words in the form; a 409, 403, 404 (readable messages); a 500 (generic, raw text never shown); unreachable; a double click sends ONE request; the page shows what the SERVER answered; a stored hostile title and message appear in the inputs as plain text. Console never printed a password or token.
- Regression: `followup-detail-ui` 29/29 (its Edit-disabled assertion updated: both buttons are enabled for ADMIN), `followups-list-ui` 44/44, `followup-status-ui` 34/34 (it consumed one more leftover: #19 is now CANCELLED).

**Real flaws found and fixed:** (1) **the prefilled contact vanished**: the placeholder option for the current contact was swapped for the real list when it loaded, dropping the selection, so the form opened on "No contact" and a save would have CLEARED the contact; the current contact is now one stable option. (2) **a silent dead Save**: clearing the due time on an open follow-up (which the screen refuses to send) counted as "no change", so Save stayed disabled with no message; Save now stays enabled whenever the form holds something the screen will refuse (blank title, no due time while open, no outcome while done) so the message appears. (3) A test used a follow-up that SALES may not edit (my mistake, fixed).

**Design decisions:** one in-place form above the cards; a diff-only body (nothing is sent when nothing changed); the due time is sent only when changed (it is prefilled to the minute) and never as null for an open or in-progress follow-up; leaving "Send quotation" removes the stored quotation explicitly and says so; the assignee choice is keep / me / remove (remove only for a draft or cancelled follow-up; no user list); switching to a Do-not-contact contact is blocked (existing ones warn); after a save the sidebar badge is told to refresh.

**Not verified:** a real 403 or 404 through the screen (stand-ins only; the real 403 was proven by curl); two people editing the same follow-up (no version check: last write wins); reassigning to another user (no user list); more than 100 contacts in the contact list (it shows the first 100); the phone layout of the form.
**Backend notes for the owner:** the 500 when `due_at` is cleared on an open or in-progress follow-up; a live follow-up can be pointed at a Do-not-contact contact; a number title is accepted; no version check.

**Changed:** new `src/components/FollowupEditForm.jsx`, `src/format/actionEdit.js`, `docs/smoke/action-update-curl.sh`, `docs/smoke/followup-edit-ui-smoke.cjs`; `src/api/actions.js` (`updateAction`), `src/components/FollowupDetail.jsx` (Edit button, form, "Follow-up updated." note with its own id `followupUpdatedNote`), `docs/smoke/followup-detail-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): bind Edit follow-up to notes-actions/action/update/`

## 2026-11-03: PUT notes-actions/action/update_status/ — status: BOUND ("Change status" on the follow-up detail) — WRITES DATA, NOT FULLY REVERSIBLE

**Scope:** the "Change status" button on `/followup-detail?id=<n>`; the form opens above the cards. "Edit" is still disabled (`action/update` is the next endpoint).

**Permission and data:** the owner chose "use my test leftovers #10 to #22 and keep them as they end up". Moves are NOT reversible (IN_PROGRESS cannot return to OPEN; reopening needs a reason and keeps old fields), so nothing was restored. #1 to #9 and #23 to #25 were NOT touched. **States after all runs:** #10 CANCELLED, #11 IN_PROGRESS, #12 OPEN, #13 CANCELLED, #14 CANCELLED, #15 DONE, #16 CANCELLED, #17 IN_PROGRESS, #18 DONE, #19 OPEN, #20 OPEN, #21 CANCELLED, #22 OPEN. Counts now: 25 follow-ups, DRAFT 2, OPEN 9, IN_PROGRESS 3, DONE 5, CANCELLED 6, overdue 5.

**Step 1, schema:** `PUT /api/v1/notes-actions/action/update_status/`, body `action_id`, `status` (OPEN | IN_PROGRESS | DONE | CANCELLED; nothing moves TO draft) plus optional `outcome`, `outcome_note` (5000), `response_sentiment`, `assigned_to_id`, `due_at`; 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/action-status-curl.sh`, a one-shot sequence of 52 cases + replays):**
- 401 (no token, garbage bearer); 400 for `{}`, a missing `action_id` or `status`, `action_id` 0 / `abc`, `status` BOGUS / lowercase / DRAFT ("Allowed values: OPEN, IN_PROGRESS, DONE, CANCELLED"), bad outcome and sentiment, `assigned_to_id` 0 and unknown ("An action can only be assigned to an active user"), `due_at` not a date, a 5001-character note, body not JSON, a list; 404 "Action not found".
- **Illegal moves are a 409 "An action cannot move from X to Y"**: DRAFT to DONE, DRAFT to IN_PROGRESS, OPEN to OPEN, DONE to CANCELLED, DONE to IN_PROGRESS, DONE to DONE, and IN_PROGRESS to OPEN. **Prerequisites are 409s with readable messages:** OPEN needs an assignee AND a due time ("A scheduled action needs an assignee and a due time", also when only one is sent); DONE needs an outcome ("An action needs an outcome before it is done"); reopening needs a reason ("Reopening an action needs a reason"; empty and spaces-only are refused too).
- **403 "Only the creator, the assignee, a manager or an admin can change an action"** for SALES on a follow-up that SALES neither made nor holds (replayed with the full response: the first scripted run printed nothing for those two cases because of a bug in my script's output handling; the server answered 403 at once). A MANAGER moved a draft they neither made nor held (200); a SALES assignee moved one they did not create (200); SALES moved one they created (200).
- **What the server does to the fields:** DONE stamps `completedAt` and stores outcome, sentiment and note; **REOPEN clears `completedAt`, KEEPS the old outcome and sentiment, REPLACES the old note with the reason, and still needs an assignee and a due time (sent or already set: a DONE with no due time answers 409 until one is sent)**; a cancel accepts and stores a note; a past due time is accepted (the follow-up becomes overdue); a follow-up whose contact is marked **Do not contact** was moved to OPEN without objection (#19), so the screen blocks that; injected `created_by_id`/`completed_at` are ignored.
- **Slips:** none this time (every "must be refused" move was refused).

**Step 6, UI (`docs/smoke/followup-status-ui-smoke.cjs`, own dev server on 5174): 34 of 34 passed** on the final run (earlier runs: 46 checks with 3 failures, explained below). Real moves picked their follow-up BY STATUS at run time, so a rerun skips what is used up.
- REAL, offered moves per current status (each from a real follow-up): DRAFT: OPEN, CANCELLED; OPEN: IN_PROGRESS, DONE, CANCELLED; IN_PROGRESS: DONE, CANCELLED; DONE: OPEN; CANCELLED: OPEN, exactly the server's table and nothing else; a single move is preselected; Save is disabled until a move is chosen; Cancel closes the form with no request.
- REAL, refused on the screen with NO request (a net aborted any status request): done without an outcome, a note of 5001 characters, reopen with no reason and with a spaces-only reason, reopen of a follow-up that has no due time without giving one, scheduling a draft without a due time.
- REAL moves: **A** (ADMIN, draft to open): one PUT with exactly `{action_id, status, due_at (explicit UTC), assigned_to_id = me}`, "Assigned to" shown read-only (no user list), the page shows the server's answer ("Open", "Status changed to Open.") and **the sidebar badge went up by one at once without leaving the page**; **E** (ADMIN, open to cancelled with a reason): exact body, the reason stored, the badge went down by one; **D** (ADMIN, in progress to done): exact body `{status DONE, outcome, response_sentiment, outcome_note}`, the Outcome card appears with "Requested sample", "Neutral" and the note, the completed time shows; **C** (MANAGER, done to open): the reason is required (and the screen says it replaces the old note), the existing due time is prefilled, the body is exactly `{action_id, status OPEN, outcome_note}` (an UNCHANGED due time and the kept assignee are NOT re-sent, so the server's seconds survive), the server kept the due time to the second, cleared the completed time and replaced the note; **B** (SALES, assignee): open to in progress, exact body `{action_id, status}`, the pill turns yellow; **F**: SALES on a follow-up they neither made nor hold sees "Change status" DISABLED with the reason; a MANAGER may change one they did not make.
- SIM (stand-in; proves UI logic, NOT the server): a 409 and a 403 show the server's readable message with the form open; a 400 about fields that are not on screen for the chosen move shows the server's own words in the form (this check was a meaningless "count >= 0" first; making it real exposed a flaw, fixed below); a 404; a 500 (generic, raw text never shown); an unreachable server; a double click sends ONE request ("Saving…", disabled); the page shows what the SERVER answered (a different title and status), not what was chosen. **Do not contact:** a stand-in DRAFT follow-up linked to the REAL contact #18 (marked Do not contact on the server): moving it to OPEN shows a red block and DISABLES Save; choosing to cancel instead removes the block.
- Regression: `followup-detail-ui` 29/29 (its "Change status disabled" assertion now expects it enabled for ADMIN), `followups-list-ui` 44/44, `followups-badge-ui` 24/24. Console never printed a password or token.

**Real flaws found and fixed:** (1) **duplicate element id**: the green "Status changed to…" note and the reason textarea both had the id `followupStatusNote`; my test waited for the note, found the textarea, and read the page before the answer arrived (three composite checks failed, the data was right). The note is now `followupStatusChanged`. (2) **an invisible error**: a server 400 about a field that is not on screen for the chosen move (e.g. `due_at` while moving to In progress) was attached to a hidden field and the user saw nothing; it now appears in the form in the server's words. (3) The prefilled due time is to the minute, so re-sending it would have silently dropped the stored seconds; it is now sent only when the user changes it.

**Design decisions:** only the moves the server allows are offered (the 409s cannot be reached from the screen except through a race); the assignee on OPEN is "keep the current one" or "me" (no user list); the change is announced to the sidebar badge through an event so it updates at once; outreach to a Do-not-contact contact cannot be scheduled (the server allows it); the page shows the server's answer after a save.

**Not verified:** a real 403 or 404 through the screen (stand-ins only; the real 403 was proven by curl); two people changing the same follow-up at once (the second gets the server's 409 message; stand-in only); `assigned_to_id` for another user (no user list); the phone layout of the form; a follow-up whose contact was deactivated later.
**Backend notes for the owner:** reopening keeps the old outcome and sentiment and replaces the note (the old note is lost); a follow-up for a Do-not-contact contact can be scheduled.

**Changed:** new `src/components/FollowupStatusForm.jsx`, `src/format/actionStatus.js`, `docs/smoke/action-status-curl.sh`, `docs/smoke/followup-status-ui-smoke.cjs`; `src/api/actions.js` (`updateActionStatus`, the change event), `src/auth/permissions.js` (`canChangeStatus`), `src/components/FollowupDetail.jsx`, `src/components/FollowupsBadge.jsx` (listens for the change), `docs/smoke/followup-detail-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): bind Change status to notes-actions/action/update_status/`

## 2026-11-03: GET notes-actions/action/get/ — status: BOUND (the follow-up detail, `followup-detail`, a NEW screen)

**Scope:** a new route `/followup-detail?id=<n>` (there was no detail screen for follow-ups). Read-only. Titles in the Follow-ups list now link to it. "Change status" and "Edit" are DISABLED with tooltips ("not connected to the server yet"): `action/update_status` is the NEXT endpoint, `action/update` after it. **No test data was created** (it reads the 25 kept follow-ups).

**Decision of the owner (this turn):** the field dictionary on the server is EMPTY (0 fields in every status, so `profile/get` returns zero modules for every company; evidence claims, conflicts and research gaps are also 0). The API cannot create dictionary rows ("an ADMIN approves rows in the admin site"), so the owner chose "do follow-up detail and status changes first"; the 144-field profile and the `schema` screen wait until someone loads and approves the dictionary. Details in CLAUDE.md (Turn 26 finding).

**Step 1, schema (re-fetched, 45 paths):** `GET /api/v1/notes-actions/action/get/`, required `action_id` (integer), optional `values`; body `ActionResponse` -> `Action` (28 fields); 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/action-get-curl.sh`, read-only):** 401 (no token, garbage bearer); 400 for `action_id` missing / `abc` / `0` / `-1` / `1.5` / `1 OR 1=1`; **404 "Action not found"** for `999999` and for the 20-digit id (all roles); `values` is validated BEFORE the lookup (`values=nonsense` is 400 even for a missing id) and `values=actionId,title` returns just those two; a repeated `action_id` takes the LAST value; ADMIN, MANAGER and SALES all get 200 for the same row. All 25 rows were read: ids and booleans are always present; `contactId/contactName`, `assignedToId/Name`, `channel`, `dueAt`, `completedAt`, `outcome`, `responseSentiment`, `outcomeNote`, `subject`, `message`, `quotationValue/Currency` and `sourceSuggestionId` can be null; `quotationValue` is a plain JSON NUMBER (1500.0, 2500.5); `origin` is `MANUAL`; a title-less logged activity carries the type's name as its title. A deactivated action and an action of a deactivated company (the schema says 404) were not testable: there is no way to deactivate one without a write.

**Step 6, UI (`docs/smoke/followup-detail-ui-smoke.cjs`, own dev server on 5174): 29 of 29 passed** (the first run's 2 stand-in failures were wrong expectations in my test: my selector matched the page's own bold "Subject:" label, and 99999999999.5 yen correctly rounds to ¥100,000,000,000).
- **REAL, ALL 25 follow-ups compared field by field with a direct API call:** title, type (header eyebrow and "Who and how"), company link, contact link or "Not linked to a contact", status label AND colour (Open blue, In progress yellow, Done green, Draft and Cancelled grey), priority pill, red Overdue pill from `isOverdue`, due in the viewer's zone or "No due date", completed or "Not done", assignee or "Unassigned", channel or "None", creator, origin, added and updated dates, subject and message, the Outcome card (only for done or with outcome data) and the Quotation card (only for quotations or with quotation data). One `action/get` per open, with a bearer.
- REAL: the hostile stored title/subject/message are TEXT (no element, no script); a quotation value shows as money ($1,500.00); a currency with no value shows "Unknown", never 0; titles in the Follow-ups list open the detail; company and contact names open their pages; the back link returns to the list; an unknown id says "not found" with no red alert; `abc`, `0`, `1.5`, the 20-digit id, `1 OR 1=1` and no id each show a message and send NO request; MANAGER and SALES see the same follow-up.
- SIM (stand-in; proves UI logic, NOT the server): a 500 (generic message, raw text never appears) with "Try again" that recovers on the real server; unreachable server; "Loading follow-up…"; hostile text and a multi-line message that keeps its line breaks (`pre-wrap`); odd data (null title, unrecognised type/channel/status/priority/outcome/response all read "Unknown", status grey, garbage dates read "No due date", missing names fall back to "User #n", missing origin "Unknown", currency without value "Unknown"); a suggestion source ("Suggestion #42"); a large yen amount formatted as money with a lower-case currency code. Console never printed a password or token.
- Regression: `followups-list-ui` 44/44, `followups-badge-ui` 24/24.

**Design decisions:** same card layout as the contact detail (header with status, priority and overdue pills; Schedule, Who and how, Record; Message; Outcome and Quotation when they apply). A message is shown as text with its line breaks and a note that nothing is sent from here. The status and Edit buttons are visible but disabled until their endpoints are bound (the same pattern the company and contact Edit buttons used). Money is formatted with the viewer's locale; an unknown currency falls back to "2500.50 CODE".

**Not verified:** a deactivated follow-up (404, needs a write); a follow-up for a contact who has since been deactivated; very long titles or messages; the mobile layout of the cards.

**Changed:** new `src/components/FollowupDetail.jsx`, `src/page-content/followup-detail.html`, `docs/smoke/action-get-curl.sh`, `docs/smoke/followup-detail-ui-smoke.cjs`; `src/api/actions.js` (`fetchAction`), `src/format/action.js` (`ACTION_SENTIMENT`, `humanizeOrigin`, `moneyLabel`), `src/routes.js` and `src/pageMarkup.js` (the new route), `src/App.jsx`, `src/boundPages.js`, `src/components/FollowupsPanel.jsx` (title links).
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): add the follow-up detail screen bound to notes-actions/action/get/`

## 2026-11-03: POST notes-actions/action/create/ — status: BOUND (Start follow-up and Log activity, `followup-new`) — WRITES DATA

**Scope:** `/followup-new`. Reached from the Follow-ups page ("+ Start follow-up", and "+ Log activity" which opens the same form on "Log something that already happened"), the company page's "Start follow-up" (`?company_id=`) and the contact page's "Start follow-up" (`?contact_id=&company_id=`). `start-followup` (an unlinked duplicate) is NOT bound and keeps its sample form and Demo badge. The old dead "+ Log activity" button is replaced by two working links. Nothing is ever SENT to anyone: the API only stores a draft message.

**Backend outage:** at the start of the turn the Django backend was not running (port 8000 answered nothing). Work stopped and was reported; the owner restarted it and every kept record was intact (15 companies, 28 contacts, 12 in company 14, 9 follow-ups, 45 schema paths).

**Permission and data:** "Create and keep them active". **Created, all ACTIVE (follow-ups #10 to #25, all in my SMOKE companies #26/#27, never company 14):** curl run: #10 (title `5`, a SLIP: a number accepted as the title), #11 SALES OPEN CALL HIGH, #12 MANAGER DONE MEETING, #13 SALES OPEN SEND_QUOTATION 2500.50 EUR, #14 DRAFT with injected system fields, #15 EMAIL with channel LINKEDIN, #16 SEND_SAMPLE with channel WHATSAPP, #17 OPEN born overdue, #18 DONE with an earlier completed_at; masked-rule rerun: #19 and #20 (an email and a call for contact #18 who is marked **Do not contact**: the server ACCEPTED them), #21 (a due time with no time zone, read as UTC); probe: #22 (a quotation currency with no value, accepted); UI runs: #23 ADMIN scheduled quotation, #24 SALES draft, #25 MANAGER logged meeting.

**Step 1, schema (re-fetched; 45 paths):** `POST /api/v1/notes-actions/action/create/`, body `CreateAction`: required `action_type`, `company_id`; optional `contact_id`, `channel`, `title` (255), `subject` (500), `message` (10000), `priority`, `due_at`, `assigned_to_id`, `outcome`, `response_sentiment`, `outcome_note` (5000), `quotation_value`, `quotation_currency`, `status` (DRAFT default | OPEN | DONE), `completed_at`. Responses 201/400/401/403/404/409.

**Step 4, backend (`docs/smoke/action-create-curl.sh`, stages 1, 2, 3; about 70 cases):**
- 401 (no token, garbage bearer); 400 for `{}` (both required messages), each required field missing, `company_id` 0 / `abc`, bad `action_type` (also lowercase), `channel`/`priority`/`outcome`/`response_sentiment` bad values (the message lists the allowed ones), `due_at` not a date, `assigned_to_id` 0 / `abc`, title 256, subject 501, message 10001, note 5001, quotation value `abc` and 3 decimals, quotation currency `US`, body not JSON, body a list.
- **TITLE rule:** a draft or scheduled action NEEDS a title ("A title is required (only a logged activity may leave it out)"), and this check runs BEFORE most others. My first run therefore never reached about a dozen rules (a missing company, a mismatched contact, the OPEN rules, an unknown assignee, a quotation on an email, the Do-not-contact contact). **I reran them with a title (stage 2):** missing or deactivated company 404; unknown contact 400 "No active contact has this id"; a contact of ANOTHER company 409 "The contact must belong to the same company as the action"; OPEN without assignee and due time 409 "A scheduled action needs an assignee and a due time" (also with only one of the two); unknown assignee 400 "An action can only be assigned to an active user"; quotation value on a non-quotation 409; `completed_at` on a non-DONE 400; DONE without outcome 400; empty, spaces-only and null titles 400. Only IN_PROGRESS and CANCELLED cannot be created (400 "Allowed values: DRAFT, OPEN, DONE").
- **A quotation value needs a currency (409); a currency alone is ACCEPTED** (the screen requires both or neither). The currency is stored in capitals.
- **SERVER DOES NOT REFUSE A FOLLOW-UP FOR A DO-NOT-CONTACT CONTACT** (#19, #20 created for contact #18). The screen therefore blocks Schedule and Draft for such a contact itself.
- **A due time with no time zone is accepted and read as UTC** (#21). The screen always sends an explicit UTC time (`toISOString()`).
- **Slips (same lesson as before):** a number as the title was accepted (#10). Flagged by the script's "!!! UNEXPECTED CREATE".
- Creates: a logged activity with no title is named after the type ("Meeting") with `completedAt` = now; the channel follows the type for EMAIL/CALL/MEETING only when none is sent, and an explicit channel is kept even if it does not match (EMAIL with LINKEDIN); an OPEN follow-up can be created already overdue (`isOverdue` true); injected `origin`, `created_by_id`, `source_suggestion_id`, `action_id`, `is_overdue` are ignored (origin MANUAL, creator = the caller); any role can create and assign to another user (SALES assigned a quotation to ADMIN).

**Step 6, UI (`docs/smoke/followup-create-ui-smoke.cjs`, own dev server on 5174): 46 of 47 passed on the run that created the data; the one failure was real and is fixed** (below), and the fixed message was re-checked in the browser with the create request blocked (0 requests, screenshot inspected). The three real creations were NOT repeated.
- REAL entry and shape: the Follow-ups page has "+ Start follow-up" and "+ Log activity" links; "+ Log activity" opens with Log chosen; "+ Start follow-up" opens on Schedule; no generic Demo badge; none of the sample content (Westfield, James Davis, AI suggestion, Aakash). Schedule shows Due and "Assigned to" = the signed-in user (read-only, there is no user list); Log shows Outcome, Their response, When and Note and makes the title optional; Draft shows neither; the Quotation box shows only for "Send quotation".
- REAL presets: the company page's and the contact page's "Start follow-up" carry the company (and the contact); the form opens with them already chosen and the company's contacts listed; `?company_id=999999` and `?contact_id=999999` say not found and offer the company search; `?company_id=abc` is ignored.
- REAL, rejected on the screen with NO request (a net that aborts any create ran, after a fresh page load each time): no company; no title (Schedule and Draft); no due time; title 256; subject 501; Log with no outcome; Log "When" in the future; note 5001; quotation value without currency, currency without value, 3 decimals, currency `US`.
- REAL Do-not-contact: a flagged contact is labelled "(Do not contact)"; choosing one on Schedule or Draft shows a red block and DISABLES Save; on Log it shows a warning and stays enabled; choosing another contact removes the block.
- REAL A (ADMIN, company page): ONE POST with a bearer and EXACTLY the typed values (company, contact, SEND_QUOTATION, EMAIL channel, HIGH, OPEN, trimmed title and subject, the message, assigned_to_id = ADMIN, `due_at` in explicit UTC, "2500.50", "EUR"); lands on the Follow-ups list with "Follow-up saved." and the new row FIRST; the server stored it; the sidebar badge went up by one; a reload drops the note.
- REAL B (SALES, contact page): a DRAFT whose body is exactly `{company_id, contact_id, action_type FOLLOW_UP, status DRAFT, priority MEDIUM, title}`: no assignee, no due time; the list shows "No due date", "Draft", "Unassigned".
- REAL C (MANAGER, "+ Log activity", company found by search): a logged MEETING with NO title: body has no title, assignee, due or completed_at; the server named it "Meeting", stamped Done, assigned to the MANAGER; the list shows "Done <time>" and "Meeting booked".
- SIM (stand-in; proves UI logic, NOT the server): server field errors beside title and due time; a 409 message in the form; a 404 under the company; a 403 message; a 500 generic (raw text never shown); an unreachable server with the "check the list before trying again" warning; a double click sends ONE request and the company cannot be changed while saving. Console never printed a password or token.
- Regression: `followups-list-ui` 44/44 (two checks now look at a page of 50 because more follow-ups exist; "+ Log activity" is asserted to be a link), `followups-badge-ui` 24/24, `company-detail-ui` 20/20 and `contact-detail-ui` 27/27 (their "Start follow-up" href assertions now expect the preset links). `contact-edit-ui`, `contact-create-ui`, `company-*` and the account suites were not rerun (they do not touch these links).

**Real flaw found and fixed:** Log with no outcome showed yup's raw message "outcome must be one of the following values: NO_RESPONSE, INTERESTED, …" instead of a readable one. It now reads "Logging an activity needs an outcome (Not applicable when there was no touchpoint)".

**Design decisions:** one form with three modes (schedule -> OPEN, draft -> DRAFT, log -> DONE) because the server's status rules are exactly those; the assignee of a scheduled follow-up is the signed-in user (no user list); the title is required except when logging; times are sent as explicit UTC; the form blocks outreach to a Do-not-contact contact (the server does not); a quotation needs value AND currency (screen rule; the server allows a currency alone); after a save the app opens the Follow-ups list with a one-time "Follow-up saved." note (newest first, the badge refreshes by itself).

**Not verified:** a real 403 or 404 through the screen (stand-ins only); a company with more than 100 contacts (the contact list shows the first 100 and says so); the Do-not-contact block for a contact whose flag changed after the form loaded; follow-up detail, update, status changes and delete (later endpoints); the mobile layout of the form.
**Backend notes for the owner:** the server accepts follow-ups for Do-not-contact contacts, reads a time without a zone as UTC, accepts a number as a title, accepts a quotation currency without a value, and checks the title before the company, contact and status rules (so many errors only appear one at a time).

**Changed:** new `src/format/actionForm.js`, `src/components/FollowupNewForm.jsx`, `docs/smoke/action-create-curl.sh`, `docs/smoke/followup-create-ui-smoke.cjs`; `src/api/actions.js` (`createAction`), `src/page-content/followup-new.html`, `src/page-content/followups.html`, `src/App.jsx`, `src/boundPages.js`, `src/components/FollowupsPanel.jsx` ("saved" note), `src/components/CompanyHeader.jsx` and `src/components/ContactDetail.jsx` (Start follow-up carries the company/contact), `docs/smoke/{company-detail,contact-detail,followups-list}-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): bind Start follow-up and Log activity to notes-actions/action/create/`

## 2026-11-02: GET notes-actions/action/count/ — status: BOUND (the Follow-ups badge in the sidebar)

**Scope:** the number next to "Follow-ups" in the sidebar (every screen). It replaces the hard-coded sample "12". Read-only; **no test data created** (it uses the nine seeded actions). The other sidebar badge, Prospects "128", has no endpoint and is still a sample.

**What the badge means (my decision, one line to change):** the signed-in user's OPEN + IN-PROGRESS follow-ups (`GET count/?assigned_to=me`, `byStatus.OPEN + byStatus.IN_PROGRESS`): the work waiting for them, the same set as "Assigned to me" on the Follow-ups screen. Drafts, done and cancelled are not counted. The tooltip adds how many are overdue, and the badge turns RED when any are. It shows NOTHING while the first answer is pending, when the call fails, when the answer is malformed, and when there is no open work (never "0", never a sample). Values above 99 read "99+" with the real number in the tooltip. It refreshes on every page change and when the tab becomes visible again; on a refresh the last real number stays until the new answer replaces it (no flicker).

**Step 1, schema:** `GET /api/v1/notes-actions/action/count/` takes the same filters as the list; returns `{total, overdue, byStatus{DRAFT, OPEN, IN_PROGRESS, DONE, CANCELLED}}`.

**Step 4, backend (`docs/smoke/actions-count-curl.sh`, 21 cases + a list cross-check, read-only):** 401 (no token, garbage bearer). **All three roles get the same global numbers** (9 total, 1 overdue, OPEN 4, IN_PROGRESS 1, DONE 2, DRAFT 1, CANCELLED 1). `assigned_to=me`: ADMIN 2 (1 open, 1 done), MANAGER 2 (1 open, 1 cancelled), SALES 4 (2 open, 1 in progress, 1 done, 1 overdue); `assigned_to=3` as ADMIN equals SALES' `me`; `abc` is 400; an unknown user id answers all zeros. **All five `byStatus` keys are always present** (0 when none). A `status` filter leaves only that status non-zero. `due`, `priority`, `search_key`, `company_id=26` narrow it like the list; a bad `status` or `due` is a 400 with the allowed values; a missing or deactivated company is a 404; paging parameters are ignored. **The count equals the list for `assigned_to=me` in every role** (total, per status, overdue).

**Step 6, UI (`docs/smoke/followups-badge-ui-smoke.cjs`, own dev server on 5174): 24 of 24 passed** (one early failure was my test: it expected the badge to vanish on an in-app refresh, which is deliberately not the behaviour).
- REAL, per role, compared with the API: ADMIN sees "1" (not red), MANAGER "1" (not red), SALES "3" in RED with the tooltip "3 open or in progress and assigned to you, 1 overdue". Each role sends exactly ONE count request after sign-in (GET, `assigned_to=me`, bearer). The old "12" is gone. Moving to another page asks again (1 request becomes 2). The Prospects "128" is untouched (known sample). For SALES, the badge equals the number of Open + In progress rows in the Follow-ups list filtered to "Assigned to me" (3 and 3).
- A screenshot of the sidebar as SALES was inspected: a red right-aligned "3" beside Follow-ups; "128" beside Prospects.
- SIM (stand-in for count; proves UI logic, NOT the server): a 500 shows NO badge, no error text in the sidebar, and the app keeps working and navigating; an unreachable server shows no badge; only done/cancelled work shows no badge; 150 open shows "99+" in red with the real numbers in the tooltip; drafts are not counted (2, not red when nothing is overdue); a malformed answer or non-numeric counts show no badge (no "NaN"); the number changes when the server's answer changes (re-read on each page change); on a first load the badge is absent until the answer arrives; on a later refresh the last real number stays until replaced. Console never printed a password or token.
- Regression: `followups-list-ui` 44/44 (its "sidebar still shows 12" assertion replaced), `me-ui` 17/17, `refresh-ui` 20/20, `logout-ui` 15/15 (which also proves that nothing but the logout call is sent when signing out: the badge sends no request after sign-out), `login-ui` 21/21. Three older suites (`me`, `refresh`, `logout`) had assumed the page makes no other API calls; they now look only at the auth calls (and logout waits for the page's own list and badge calls to finish before it starts counting). The `password`, `register` and `usercreate` suites were NOT rerun (they change or create accounts; they do not touch the sidebar).

**Not verified:** a user with an unrecognised role (the Follow-ups link is hidden for them and the badge does not call; checked by reading the code, not by a test); more than a handful of real follow-ups; the badge on a very narrow phone layout; changes made by another user while this tab stays open (it refreshes on page change or when the tab becomes visible, not by polling).
**Backend notes for the owner:** none new. (The count endpoint behaves well. It does not accept a list of statuses, so "open or in progress" needs `byStatus`.)

**Changed:** new `src/components/FollowupsBadge.jsx`, `docs/smoke/actions-count-curl.sh`, `docs/smoke/followups-badge-ui-smoke.cjs`; `src/api/actions.js` (`fetchActionCount`), `src/shell.js` (the static "12" became a mount point), `src/App.jsx` (portal into `#followupsBadgeRoot`), `src/styles/react-app.css` (`.badge-count-overdue`), `docs/smoke/followups-list-ui-smoke.cjs`, `docs/smoke/me-ui-smoke.cjs`, `docs/smoke/refresh-ui-smoke.cjs`, `docs/smoke/logout-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): show the real open follow-up count on the sidebar badge`

## 2026-11-02: GET notes-actions/action/get_all/ — status: BOUND (the Follow-ups list, `followups`) — SEEDED TEST DATA

**Scope:** the `followups` screen (sidebar Follow-ups). Read-only in the app. NOT part of this binding: the "+ Log activity" button (it is now DISABLED with a tooltip: `action/create` is not bound), the sidebar badge "12" (still a sample: `action/count` is the NEXT endpoint), and creating/updating/deleting follow-ups.

**Permission and data:** the database held NO actions, so with the owner's go-ahead ("create about 8 and keep them active") I created nine through the API with curl (`docs/smoke/actions-seed.sh`; `action/create` and `action/update_status` are unbound, so no screen was involved). **Created, all ACTIVE:** actions #1 to #9, all in my SMOKE companies #26 and #27 (never company 14): #1 ADMIN OPEN EMAIL HIGH overdue (assigned SALES), #2 SALES OPEN CALL due in an hour (SALES), #3 MANAGER OPEN MEETING LOW due in 3 days (MANAGER), #4 SALES DRAFT SEND_SAMPLE with a hostile title/subject/message and no due date, #5 SALES DONE CALL INTERESTED/POSITIVE, #6 ADMIN DONE EMAIL NO_RESPONSE with no title (the server defaults it to "Email"), #7 ADMIN OPEN SEND_QUOTATION HIGH 1500.00 USD due in 10 days with no contact (ADMIN), #8 SALES FOLLOW_UP moved to IN_PROGRESS, #9 MANAGER OTHER moved to CANCELLED.

**Step 1, schema (re-fetched; still 45 paths):** `GET /api/v1/notes-actions/action/get_all/`. Params: `page_num`, `limit`, `search_key`, `sort_by`/`sort_order`, `values`, dedicated filters `status`, `priority`, `action_type`, `channel`, `outcome`, `company_id`, `contact_id`, `assigned_to` (id or `me`), `due` (overdue|today|this_week), `due_from`/`due_to` (ISO), `from_date`/`to_date` (DD-MM-YY), and the generic `filter_key`/`filter_value`. Body `ActionListResponse` -> `ActionPage` of `Action` (28 fields incl. `companyName`, `contactName`, `assignedToName`, `createdByName`, `isOverdue`).

**Step 4, backend (`docs/smoke/actions-list-curl.sh`, read-only, about 90 GETs):**
- 401 (no token, garbage bearer). **All three roles see all 9 actions** (no per-user scoping).
- Paging: `page_num` (the prompt's `page` is silently IGNORED), `limit` 1 to 100 (0, 101, `abc` are 400), `page_num` 0 is 400, a page past the end is a 400 on `page_num`. `nextPageUrl` present when more pages exist.
- **Default order is newest first** (matches `createdAt desc`). Sorting by `dueAt`, `priority`, `status`, `createdAt` works both ways; `sort_by=nonsense` is 400 `Unsupported column name`; `sort_order=sideways` is 400. **Ascending `dueAt` lists actions WITH NO due date first** (DRAFT/DONE rows), an awkward to-do order.
- Filters: every enum filter works and a bad value is a clear 400 listing the allowed values (case-sensitive: `open` is 400); `company_id` for a missing or deactivated company is a 404, for an unknown contact/assignee an empty list; `assigned_to=abc` is 400; `due=overdue|today|this_week` look at open/in-progress only (1, 1 and 3 rows here); `due_from` with a date only is accepted; `due_from` after `due_to` is 400; `from_date`/`to_date` are DD-MM-YY and ISO is a 400; `search_key` matches the TITLE and SUBJECT only (not the message, company or contact).
- **BACKEND BUG (report it): `filter_key=companyId&filter_value=abc` is HTTP 500 with the raw Django message in `error`** ("Field 'company_id' expected a number but got 'abc'."), request id `54f7e72c26a8496fb302afb77fc3f92b` (same class as the contacts `doNotContact` 500). Also, the generic pair behaves unlike the contacts list: `filter_key` alone returns NOTHING, `filter_value` alone returns EVERYTHING, and an unknown value (`status`/`BOGUS`) silently returns nothing. The screen therefore uses the dedicated filters only.
- `count` agrees with the list for the same filters (total, status, company, overdue, assignee, priority) and returns `byStatus` for all five statuses plus `overdue`.

**Step 6, UI (`docs/smoke/followups-list-ui-smoke.cjs`, own dev server on 5174): 44 of 44 passed**, no new data created.
- REAL (the nine seeded actions, compared with direct API calls): opening Follow-ups sends ONE `get_all?page_num=1&limit=10&sort_by=createdAt&sort_order=desc` with a bearer; no generic Demo badge, none of the sample content (Westfield, Nikko, James Davis, Aakash, Rahul, Priya, "Team-owned fields"); "+ Log activity" is disabled with a tooltip. All 9 rows equal the API (due time in the viewer's zone with a red "Overdue" pill from `isOverdue`, "No due date", "Done <time>", title and type, company link, contact link or "Not linked", channel or "None", status, priority, assignee or "Unassigned", outcome or "None yet", added date). The hostile title is TEXT (no element, no script). The five statuses have their own label and colour; High is red.
- REAL filters, each compared with the API's answer for the same query: Status = Open, plus Priority = High, Type = Call, Due = Overdue / Due today / Due this week (with the note that due filters cover open and in-progress only), Assigned to me (`assigned_to=me`), search (ONE debounced request, `search_key`), no-match message with "Clear filters", and Clear filters restores the default request. Sorting: Due (asc then desc), Priority, Status, Added each send the right `sort_by`/`sort_order`, reset to page 1, show the API's order and the arrow. Company and contact names open their pages.
- REAL roles: MANAGER and SALES see the same nine; "Assigned to me" shows 2 (MANAGER) and 4 (SALES), exactly the API's lists for those users.
- SIM (stand-in for get_all with 23 generated rows; proves UI logic, NOT the server): counter and range, Next/Previous across 3 pages, a sort or filter change from a later page returns to page 1, 25 per page, the empty database message, hostile text, unrecognised type/channel/status/priority/outcome read "Unknown" with grey pills, a null title reads "Unknown", a garbage due date reads "No due date", a missing assignee name falls back to "User #77", a 500 (generic, raw text never shown) with "Try again" that recovers on the real server, unreachable server, "Loading follow-ups…". Console never printed a password or token.
- Regression: `companies-list-ui` 21/21, `contacts-list-ui` 20/20.

**Design decisions:**
- Newest first by default (the server's own default; sent explicitly so the Added arrow shows), the lesson from the Companies and Contacts lists.
- The sample screen's columns "Last outcome / Next action / Owner" became Due, Follow-up (title + type), Company, Contact, Channel, Status, Priority, Assigned to, Outcome, Added: only what the API provides. The static "Team-owned fields" paragraph was dropped (it described fields this API does not have).
- "Assigned to" = `assignedToName`; the creator (`createdByName`) is not shown. Subject, message, quotation value/currency, sentiment and note are not in the list (they belong to the detail, `action/get`, a later endpoint).
- Status is its own set of five labels (Draft, Open, In progress, Done, Cancelled); it is NOT the verification `StatusBadge` (that one is only for verification statuses).

**Not verified:** more than 100 follow-ups; a real empty database (the empty state is stand-in only: the seeded rows are kept); `due_from`/`due_to`, `channel`, `outcome` and `contact_id` filters through the screen (not offered; curl only); an action whose company was deactivated meanwhile (the schema says such actions are never returned); the mobile layout of the 10-column table; how "today" and "overdue" behave around midnight in the server's time zone.
**Backend notes for the owner:** the `companyId` 500; generic filter pair inconsistencies; `dueAt` ascending puts undated actions first; `search_key` covers title and subject only; the sidebar badges (128, 12) need `action/count` and a prospects count.

**Changed:** new `src/api/actions.js`, `src/format/action.js`, `src/components/FollowupsPanel.jsx`, `docs/smoke/actions-seed.sh`, `docs/smoke/actions-list-curl.sh`, `docs/smoke/followups-list-ui-smoke.cjs`; `src/page-content/followups.html`, `src/App.jsx`, `src/boundPages.js`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(followups): bind the Follow-ups list to notes-actions/action/get_all/`

## 2026-11-01: PUT companies/contact/update/ — status: BOUND (Edit on the contact detail) — WRITES DATA, RESTORED

**Scope:** the "Edit" button on `/contact-detail?id=<n>`; the form opens in place of the three cards. Owner's choice: edit only my SMOKE contacts and RESTORE them. Never touched: contacts #1 to #12 (company 14). The Add contact form was refactored onto the same shared fields.

**Step 1, schema:** `PUT /api/v1/companies/contact/update/`, body `UpdateContact`: `contact_id` (required) plus any of `full_name`, `job_title`, `seniority`, `department`, `buying_role`, `influence_level`, `email`, `phone`, `linkedin_url`, `preferred_channel`, `external_ref`, `do_not_contact`. "Send only what changes. A field set to null is cleared; a field left out is not touched. A contact cannot be moved to another company." Responses 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/contact-update-curl.sh`, 51 cases, snapshot first + restore on exit):**
- 401 (no token, garbage bearer). 400: `contact_id` missing / 0 / `abc`, body not JSON / a list, name empty / null / spaces / 256 chars, email `not-an-email` / with a space / 255 chars, LinkedIn `not a url` / `javascript:alert(1)` / 501 chars, each enum with a bad value, phone 51, job title / reference 256, `do_not_contact` `abc` and null. **An update with only `contact_id` is a 400: "Provide at least one field to change".** 404 `Contact not found` for the 20-digit id and a never-existing id.
- **409 "A contact with this email already exists for this company"** when the new email belongs to another contact of the same company (other capitals); re-sending a contact's OWN email is fine (200).
- **Partial update works** (only the phone changed, everything else stayed). `null` clears every nullable field; `""` clears the text fields AND the email; **`""` for an enum (seniority) is a 400, so enums must be cleared with null**. The email is lower-cased, text is trimmed, injected `data_origin`/`verification_status`/`confidence`/`created_by_id` and a **`company_id` in the body are IGNORED** (the contact stayed in its company). The same values again answer 200; a duplicate name is allowed.
- **Who may edit:** SALES on a contact ADMIN added in a company ADMIN owns: **403** "Only the person who created this record, the sales owner of its company, a manager or an admin can change it"; SALES on a contact SALES added: 200; SALES on a contact ADMIN added in a company SALES OWNS: 200; MANAGER and ADMIN on any contact: 200.
- **Slips (same lesson):** case 15 (`full_name: 5`, a number) answered 200 (stored "5"); case 33 (`do_not_contact: "yes"`, text) answered 200 (stored TRUE). Flagged by the script, undone by the restore.
- **Not testable without more writes:** a deactivated contact and a contact of a deactivated company (the schema says 404).
- **Restore:** #15, #16, #17, #18 were put back and each compared with its snapshot: identical except `updatedAt`; #19 and #20 verified untouched.

**Step 6, UI (`docs/smoke/contact-edit-ui-smoke.cjs`, own dev server on 5174, edits #16 and restores it): 37 of 37 passed** on the first run.
- REAL, who sees Edit enabled (SALES): on #16 (SALES added it) ENABLED at once with NO company lookup; on #15 (ADMIN added it in a company ADMIN owns) DISABLED after ONE company lookup, with the reason as its tooltip; on #17 (ADMIN added it, in a company SALES owns) ENABLED after one lookup. ADMIN and MANAGER: enabled with no lookup, and the form opens with the server's values (nothing saved).
- REAL, the form: opens prefilled with exactly the stored values (all 12 fields); the company is shown as text ("a contact cannot be moved to another company"), no company picker; Save is disabled until something changes (changing fields and putting the originals back disables it again); Edit is disabled while editing; the cards are hidden; Cancel sends nothing; reopening after a save shows the NEW values.
- REAL, rejected on the screen with NO request (a net that aborts any update ran during these): emptied name, spaces-only name, 256-char name, email `a@`, LinkedIn `javascript:alert(1)` and `ftp://x.com/y`, phone 51, job title 256, reference 256.
- REAL, saves: changing ONLY the phone sends ONE PUT with a bearer and exactly `{contact_id, phone}`; the page shows "Contact updated." and the new phone; the server changed only that field (and updatedAt); a reload keeps it and drops the note. Changing every field sends exactly the fields that differ, trimmed (email as typed, `do_not_contact:true` a real boolean); the page shows the server's values (lower-cased email, Director, Quality, Final approver, Low, Call, reference); ticking Do not contact shows the red badge and note and disables Start follow-up straight away. The current email in other capitals is NOT a change (Save stays disabled). Another contact's email in the same company is refused (409): the message sits beside the email box, the form stays open, the stored email is unchanged. Emptying everything and unticking Do not contact sends null for each cleared field (enums as null, never ""), `do_not_contact:false`, and not the name; the server cleared them, the page says Unknown, the red badge and note are gone and Start follow-up is a link again.
- SIM (stand-in; proves UI logic, NOT the server): 400 field errors beside name, email and LinkedIn (no banner, values kept, Save usable); the server's readable 403 message; 404 "Contact not found"; 500 generic (raw text never appears); unreachable server; a double click sends ONE request, button "Saving…" and disabled; the page shows what the SERVER answered, not what was typed.
- Final state: #16 identical to its snapshot except `updatedAt`; #15, #17, #18, #19 checked untouched. Console never printed a password or token.
- Regression: `contact-create-ui` 40/40 (this run created #26 `SMOKE Contact 1793511501 UI-A` ADMIN, company 26, and #27 `... UI-B` SALES, company 27, kept active), `contacts-list-ui` 20/20, `company-contacts-ui` 24/24, `contact-detail-ui` 27/27 (its "Edit is disabled" assertion updated: Edit is live).

**Design decisions:**
- **Edit in place** on the contact page; the header shows what the SERVER answered after saving. The company is not editable (the server ignores `company_id`), so it is only shown.
- **Diff-only body** (`changesOf` in `src/format/contactForm.js`): only changed fields; nothing is sent when nothing changed; a cleared field is sent as null (never ""); an email that only differs in capitals is not a change. A blanked name still enables Save so its "required" message shows (same fix as company edit). No version check exists, so concurrent edits are last-write-wins on the fields this user changed.
- **Who may edit:** a contact carries its creator but NOT its company's owner, so the button is enabled for ADMIN, MANAGER and the creator at once, and for a SALES user who did not add it only after one company lookup shows they own the company (`canEditContact` in `src/auth/permissions.js`). If that lookup fails the button stays enabled and the server's 403 speaks.
- Shared pieces now serve Add and Edit: `src/format/contactForm.js` (rules, server-field map, diff) and `src/components/ContactFormParts.jsx` (fields).

**Not verified:** a real 403 or 404 through the screen (stand-ins only; the real 403 was proven by curl); editing a contact while someone else edits it; a MANAGER saving (opened only); the mobile layout of the form; a deactivated contact (no write to make one).
**Backend notes for the owner:** a number is accepted as `full_name`, the text "yes" as `do_not_contact=true`; enums cannot be cleared with `""`; `company_id` in the body is silently ignored; no version check; a contact carries no company-owner information.

**Changed:** new `src/components/ContactEditForm.jsx`, `src/components/ContactFormParts.jsx`, `src/format/contactForm.js`, `docs/smoke/contact-update-curl.sh`, `docs/smoke/contact-edit-ui-smoke.cjs`; `src/api/contacts.js` (`updateContact`), `src/auth/permissions.js` (`canEditContact`), `src/components/ContactDetail.jsx` (Edit button, form, owner lookup, "Contact updated." note), `src/components/ContactNewForm.jsx` (shared fields), `docs/smoke/contact-detail-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(contacts): bind Edit contact to companies/contact/update/`

## 2026-11-01: POST companies/contact/create/ — status: BOUND (the Add contact screen, `contact-new`) — WRITES DATA

**Scope:** `/contact-new` (the Contacts list's "+ Add contact" button, and a new "Add contact" button on the company page's Contacts card that opens it with that company chosen: `/contact-new?company_id=<n>`). `add-contact` (an unlinked duplicate) is NOT bound and keeps its sample form and Demo badge.

**Permission:** the owner chose "create and KEEP them active". All new contacts are in my SMOKE companies #26 and #27, NEVER in company 14 (its 12 contacts are counted by other suites). **Records created (all ACTIVE):** curl run: #13 (named `5`, SLIP), #14 (`SMOKE Reject`, Do-not-contact true, SLIP), #15, #16, #19, #20 (company 26), #17, #18 (company 27); UI runs: #21 (`No Company`, STRAY from a test bug, below), #22 `UI-A` and #23 `UI-B` (first UI run), #24 `SMOKE Contact 1793454640 UI-A` (ADMIN, company 26) and #25 `... UI-B` (SALES, company 27, Do-not-contact) from the final run. Thirteen contacts (#13 to #25), none deleted. Company 26 holds 9, company 27 holds 4.

**Slips (the server must never be assumed to reject):** curl case 14 sent `full_name: 5` (a number) and the server stored "5"; curl case 30 sent `do_not_contact: "yes"` (text) and the server stored TRUE. Both were flagged by the script's "!!! UNEXPECTED CREATE" guard. **My UI test also created a stray contact:** the "empty name" rejection case navigated to the same route without remounting, so the form still held "No Company" from the previous case and the Save went through (#21). The suite now reloads the page before each rejection case AND aborts any create request during the rejection-only section (it is still counted), so a slip there cannot write anything. The duplicate-email attempt was REFUSED by the server (409), nothing created.

**Step 1, schema (re-fetched):** `POST /api/v1/companies/contact/create/`, body `CreateContact`: required `company_id`, `full_name` (max 255); optional `job_title` (255), `seniority`, `department`, `buying_role`, `influence_level` (LOW|MEDIUM|HIGH), `email` (email, max 254), `phone` (50), `linkedin_url` (URI, max 500), `preferred_channel`, `external_ref` (255), `do_not_contact` (boolean). Responses 201/400/401/403/404/409. Data origin, verification status and creator are system-set.

**Step 4, backend (`docs/smoke/contact-create-curl.sh`, 39 cases):**
- 401 (no token, garbage bearer). 400: `{}` (both required messages), each required field missing, `company_id` 0 / `abc`, empty / null / spaces-only / 256-char name, email `not-an-email` / with a space / 255 chars (`Enter a valid email address.`, `no more than 254`), LinkedIn `not a url` / `javascript:alert(1)` (`Enter a valid URL.`) / 501 chars, each enum with a bad value (the message lists the allowed values), phone 51, job title / reference 256, `do_not_contact: "abc"` (`Must be a valid boolean.`), body not JSON, body a list. 404 `Company not found` for a never-existing and a DEACTIVATED company.
- **Creates:** ADMIN with every field and injected `data_origin`/`verification_status`/`confidence`/`created_by_id`/`contact_id`: all IGNORED (stored USER_ENTERED, USER_PROVIDED, confidence null, creator = the caller). The **email is trimmed and LOWER-CASED** (`Smoke.Full...@Example.com` stored as `smoke.full...@example.com`). SALES can add a contact to a company owned by ADMIN (any role may add to any company). **409 "A contact with this email already exists for this company"** for the same email in different capitals in the same company (MANAGER); the SAME email in ANOTHER company is allowed (201). Several contacts WITHOUT an email in one company do not collide. A duplicate NAME in the same company is allowed. Explicit nulls and `""` store as null. Surrounding spaces in name and email are trimmed.

**Step 6, UI (`docs/smoke/contact-create-ui-smoke.cjs`, own dev server on 5174): 40 of 40 passed** (first runs: a real bug and a test bug, below).
- REAL entry: "+ Add contact" on the Contacts list opens `/contact-new`; no generic Demo badge; none of the sample content (Location, Westfield, Nikko, Champion, verification dropdown); 13 controls (company search + the 11 API fields + Do not contact). The company page's Contacts card has "Add contact" for THAT company; it opens the form with the company already chosen (one `company/get`, NO company search request). `?company_id=<missing>` says not found and offers the search; `?company_id=abc` is ignored (no request).
- REAL company search: with nothing typed it asks for the 8 newest companies (`limit=8&sort_by=createdAt&sort_order=desc`) and lists exactly the API's rows; typing sends ONE debounced request with `search_key` and the rows equal the API's; a no-match search says so; choosing shows the name with "Change"; Change returns to the search.
- REAL, rejected on the screen with NO request: no company chosen ("Choose a company."), empty name, spaces-only name, 256-char name, email `a@` and with a space, LinkedIn `javascript:alert(1)` / `not a url` / `ftp://x.com/y` (the app only links http/https), phone 51, job title 256, reference 256.
- REAL, ADMIN with every field via the company page: ONE POST with a bearer and EXACTLY the typed values trimmed (company, name, job title, seniority, department, buying role, influence, email, phone, LinkedIn, channel, reference, `do_not_contact:false` as a real boolean); it lands on `/contact-detail?id=<new>` with "Contact added." and the page shows what the SERVER stored (lower-cased email, "User-provided", WhatsApp, Economic buyer); a reload drops the note; the company's Contacts card lists the new contact FIRST with the total up by one; the Contacts list shows it in its first row.
- REAL duplicate email through the screen: refused (409), the message sits beside the email box, everything typed and the chosen company stay, NO contact added; Cancel (opened from a company) returns to that company.
- REAL, SALES with the company found by search, name only + Do not contact: the body is exactly `{company_id, full_name, do_not_contact:true}`; stored for that company with SALES as creator; the detail shows the red badge and note, a DISABLED Start follow-up and "Unknown" for empty fields; Cancel (opened from the list) returns to the list.
- SIM (stand-in; proves UI logic, NOT the server): 400 field errors beside name, email and LinkedIn with no banner and everything kept; a 404 shown under the company; a 403 message; a 500 generic (raw text never appears); unreachable server with the "check the company's Contacts before trying again" warning; a double click sends ONE request, the button reads "Saving…" and the company cannot be changed meanwhile.
- Regression: `contact-detail-ui` 27/27, `company-detail-ui` 20/20; `contacts-list-ui` now 20/20 and `company-contacts-ui` 24/24 after updating their expectations for the new default order (below).

**Real bug found and fixed:** moving between two different `?company_id` values on the same route (the page does not remount) left the previously chosen company in place, so a missing company was not reported. The company choice now resets whenever the preset changes.
**Same lesson as the companies list, applied up front:** the server's default order is not by age, so a new contact would land anywhere. The Contacts list AND the company page's Contacts card now default to Added, newest first (`sort_by=createdAt&sort_order=desc`); the suites' fixtures and expected parameters were updated and a real-data check was added to the Contacts list suite.

**Design decisions:** the company is chosen with a search over the Companies list (the API has no picker endpoint), preselected when opened from a company; Do-not-contact is a plain checkbox sent as a real boolean; LinkedIn must be a full http(s) address on the screen (the server also accepts ftp); the old Location field and the fixed company list are gone (no such field); no verification status is offered (system-set); after a save the app opens the new contact's detail with a one-time "Contact added." note.

**Not verified:** a real 403 or 404 through the screen (stand-ins only; the 404 for a deactivated company was proven by curl); a company with hundreds of search matches (the picker shows 8 and says to type to narrow); a MANAGER creating through the UI; the mobile layout.
**Backend notes for the owner:** a number is accepted as `full_name` (and as `display_name`), the text "yes" is accepted as `do_not_contact=true`, emails are lower-cased silently, duplicate names are allowed, and there is no company search/picker endpoint beyond the list.

**Changed:** new `src/components/ContactNewForm.jsx`, `src/components/CompanyPicker.jsx`, `docs/smoke/contact-create-curl.sh`, `docs/smoke/contact-create-ui-smoke.cjs`; `src/api/contacts.js` (`createContact`), `src/page-content/contact-new.html`, `src/App.jsx`, `src/boundPages.js`, `src/components/ContactDetail.jsx` ("Contact added." note), `src/components/CompanyContactsCard.jsx` (Add contact button, newest first), `src/components/ContactsPanel.jsx` (newest first), `docs/smoke/contacts-list-ui-smoke.cjs`, `docs/smoke/company-contacts-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(contacts): bind Add contact to companies/contact/create/`

## 2026-11-01: PUT companies/company/update/ — status: BOUND (Edit on the company page) — WRITES DATA, RESTORED

**Scope:** the "Edit" button on `/company?id=<n>`; the edit form opens in place of the facts. Owner's choice: edit only my SMOKE test companies and RESTORE them. Not touched: `TechQRT` (#23) and any other record. The Add company form was refactored onto the same shared fields.

**Step 1, schema:** `PUT /api/v1/companies/company/update/`, body `UpdateCompany`: `company_id` (required) plus any of `display_name`, `entity_kind`, `primary_domain`, `country_code`, `owner_id`, `external_ref`. "Send only what changes. A field set to null is cleared; a field left out is not touched." Responses 200/400/401/403/404/409.

**Step 4, backend (`docs/smoke/company-update-curl.sh`, 39 cases, snapshot first + restore on exit):**
- 401 no token / garbage bearer. 400: `company_id` missing, 0, `abc`; body not JSON; body a JSON list; empty name, null name, spaces-only name, 256-char name/domain/reference, `entity_kind` null and BOSS, country `USA`, `owner_id` 0 / `abc` / 999999 (`No active user has this id`). 404 `Company not found`: never-existing id, the 20-digit id, and a DEACTIVATED company (it cannot be edited or revived).
- **An update with only `company_id` is a 400: "Provide at least one field to change"** (so the screen never sends an empty edit).
- **Partial update works:** changing only `external_ref` left every other field as it was. `null` AND `""` both clear domain, country, owner and reference. Name and type can never be cleared. The name is trimmed, the country upper-cased, injected `identity_confidence`/`merged_into_id`/`created_by_id` ignored. The same values again answer 200. A duplicate name is allowed.
- **Who may edit:** SALES on a company made and owned by ADMIN: 403 "Only the person who created this record, the sales owner of its company, a manager or an admin can change it"; SALES on a MANAGER's company with no owner: 403; SALES on a company SALES made: 200; SALES on a company ADMIN made but SALES OWNS: 200; MANAGER and ADMIN on any company: 200; the creator who handed the ownership to someone else can STILL edit it.
- **Slip (same lesson as before):** case 15 (`display_name: 5`, a number) was expected to be rejected and answered 200: the server stores "5". Flagged by the script, undone by the restore.
- **Restore:** all five touched records (#16, #18, #19, #24, #25) were put back with `PUT` and each compared with its snapshot: identical except `updatedAt`.

**Step 6, UI (`docs/smoke/company-edit-ui-smoke.cjs`, own dev server on 5174, edits #19 and restores it): 34 of 34 passed** (first run 32/34: a real flaw, below).
- REAL, who may edit: SALES on #24 (made and owned by ADMIN): Edit is DISABLED with the reason as its tooltip; SALES on #19 (SALES made it): enabled; ADMIN and MANAGER on #19: enabled and the form opens with the server's values (nothing saved).
- REAL, the form: opens prefilled with exactly the stored values; the type list has no "Not set"; the owner defaults to "Keep current owner (…)" and offers "Assign to me (name)" (and "Remove the owner" only when there is an owner, never "assign to me" when I already own it); Save is DISABLED until something changed (typing the original value back disables it again); Edit is disabled and the facts hidden while editing; Cancel sends nothing and shows the stored values again; reopening after a save shows the NEW values.
- REAL, rejected on the screen with NO request: emptied name, spaces-only name, 256-char name, domain that is a web address, country `U1`, 256-char reference.
- REAL, saves: changing ONLY the reference sends ONE PUT with a bearer and exactly `{company_id, external_ref}`; the page shows "Company updated.", the new value, and the server changed only that field (and updatedAt); a reload keeps the value and drops the note. Changing name + domain + country + type + owner sends exactly those five (trimmed, `GB`, `owner_id` = the signed-in user) and NOT the unchanged reference; the page shows the stored values (name, United Kingdom, Both, domain, owner name). Clearing domain, country, reference and removing the owner sends `null` for each (and not the name or type); the server cleared them and the page says Unknown / Unassigned.
- SIM (stand-in; proves UI logic, NOT the server): 400 field errors next to their fields (no banner, values kept, Save usable); 400 on `owner_id` next to the owner choice; 403 shows the server's readable message with the form and values kept; 404 "Company not found"; 500 generic (raw text never appears); unreachable server; a double click sends ONE request and the button reads "Saving…"; the page shows what the SERVER answered, not what was typed.
- Regression: `company-create-ui` 27/27 (this run created #26 `SMOKE-1793452705-ui-A` ADMIN and #27 `SMOKE-1793452705-ui-B` SALES, kept active under the create permission), `companies-list-ui` 21/21, `company-contacts-ui` 24/24, `company-detail-ui` 20/20 (its "Edit is disabled" check updated: Edit is now live).
- Final state: #19 identical to its snapshot except `updatedAt`; #24 untouched (checked).

**Real flaw found by the suite and fixed:** emptying the name and changing nothing else left Save disabled ("nothing changed") with no message, a silent dead button. A blanked name now counts as a change, so Save works and shows "This field is required." (no request).

**Design decisions:**
- **Edit in place** on the company page (no new route): the form replaces the facts; the header shows what the SERVER answered after saving.
- **Diff-only body.** Only changed fields are sent (`changesOf` in `src/format/companyForm.js`); nothing is sent when nothing changed. This also limits overwriting someone else's concurrent edit to the fields this user changed (the API has no version check, so the last write wins on those fields).
- **Owner:** the API has no user list, so the choices are keep / assign to me / remove. The Edit button is enabled by `canEditCompany` (creator, owner, MANAGER or ADMIN); the server stays the real control and its 403 is shown.
- Shared pieces: `src/components/CompanyFormParts.jsx` (fields) and `src/format/companyForm.js` (rules, server-field map, diff) now serve Add and Edit.

**Not verified:** a real 403 or 404 through the screen (stand-ins only; the real 403 was proven by curl); editing while another user edits the same company (no version check exists); a MANAGER saving (opened only); the mobile layout of the form; a company with a very long name in the header.
**Backend notes for the owner:** a number is accepted as `display_name` (create and update); duplicate names are allowed; no version/etag, so concurrent edits overwrite; no user list endpoint.

**Changed:** new `src/components/CompanyEditForm.jsx`, `src/components/CompanyFormParts.jsx`, `src/format/companyForm.js`, `docs/smoke/company-update-curl.sh`, `docs/smoke/company-edit-ui-smoke.cjs`; `src/api/companies.js` (`updateCompany`), `src/auth/permissions.js` (`canEditCompany`), `src/components/CompanyHeader.jsx` (Edit button, form, "Company updated." note), `src/components/CompanyNewForm.jsx` (uses the shared fields), `docs/smoke/company-detail-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(companies): bind Edit company to companies/company/update/`

## 2026-11-01: fix after owner testing — a new company must be owned by the person who adds it (Add company)

**Report:** after saving, the new company's owner read "Unassigned". It should be the signed-in user who created it, shown by name.
**Cause:** my form defaulted the owner to "Unassigned" and only offered "Me" as an option, so `owner_id` was normally not sent (the API leaves the owner empty unless asked).
**Fix (`src/components/CompanyNewForm.jsx`):** the owner is always the signed-in user. The "Account owner" box is now read-only and shows the user's name (fallback: email, then `User #id`); `owner_id` is ALWAYS sent. After a reload the user is empty until `/auth/me` answers, so the box reads "Loading…" and Save stays disabled until the name is there (an owner is never missing). A server 400 on `owner_id` (e.g. the user was deactivated meanwhile) still shows next to the owner box. There is no one else to pick: the API has no user-list endpoint.
**Evidence:** `company-create-ui-smoke.cjs` 27/27 (was 26; one new check). REAL: the owner box shows the signed-in ADMIN's name, disabled and read-only, with no "Unassigned" anywhere in the form; ADMIN with every field posts `owner_id` = the ADMIN and the stored record has `ownerId` = the ADMIN, and the company page shows `Owner <ADMIN name>`; SALES with the name only now posts `{display_name, owner_id}`, the stored record has `ownerId` = the SALES user and `ownerName` = the SALES user's name, and the page shows that name (and "Unknown" for the other empty facts), not "Unassigned". SIM (new): with `/auth/me` slowed, right after a reload the owner box reads "Loading…" and Save is disabled; when the profile arrives it shows the name and Save is enabled.
**Test data:** this rerun created 2 more companies, KEPT ACTIVE under the standing "create and keep" permission: #24 `SMOKE-1793451617-ui-A` (ADMIN, owner ADMIN), #25 `SMOKE-1793451617-ui-B` (SALES, owner SALES).
**Not changed:** the 10 older records (#15 to #23, including the owner's own `TechQRT` #23) keep their empty owner. They can only be fixed with `company/update`, the next step; nothing was modified.
**Not verified:** a MANAGER creating (same code path as ADMIN/SALES; the owner's own #23 was created by MANAGER without an owner). `npm run lint` and `npm run build` exit 0.
**Proposed commit:** `fix(companies): make the signed-in user the owner of a company they add`

## 2026-11-01: fix after owner testing — a company just added did not seem to be in the Companies list

**Report:** after Add company the app opened the new company's page, but the owner did not find it in the list.
**Investigation (read-only, nothing created):** the owner's company is #23 `TechQRT` (created by the MANAGER account). The API returned it (`get_all` page 1, 10 of 10 active companies), no cache headers are sent (`Vary: Accept, origin` only), and a browser run as the MANAGER, opening `/company?id=23` and then clicking Companies, showed it as row 10 of 10. So the data path works; I could NOT reproduce a missing row.
**Cause found (the likely reason it was missed):** with no sort chosen, the server returns companies ALPHABETICALLY by name (`5`, `SMOKE-...`, `TechQRT`), not newest first. A new company lands wherever its name sorts: here the last row, and once there are more than 10 companies, possibly on page 2 or in the middle. Nothing in the list pointed at the new row.
**Fix:** the Companies list now sorts by Added, newest first, by default (`sort_by=createdAt&sort_order=desc`); the Added header shows the arrow; clicking any header sorts as before (clicking Added flips to oldest first). Changed `src/components/CompaniesPanel.jsx`.
**Evidence:** `companies-list-ui-smoke.cjs` 21/21 (new REAL checks, run because the database holds data: first request carries the sort, the rows equal the API's `createdAt desc` page, the first row is the newest company `TechQRT`, Added shows the descending arrow, clicking Added flips to asc). The stand-in fixtures now have newest-first dates so they keep their old row order. `company-detail-ui` and `company-contacts-ui` do not touch this code and were not rerun. `npm run lint` and `npm run build` exit 0.
**Not verified:** the owner's exact click path on their own screen (I do not know which role, filters or page size they had); if the company is still missing after this change, the cause is something else and I need what they saw.
**Proposed commit:** `fix(companies): list newest companies first so a new company is easy to find`

## 2026-11-01: POST companies/company/create/ — status: BOUND (the Add company screen, `company-new`) — WRITES DATA

**Scope:** `/company-new` (the Companies list's "Add company" button). `add-company` (a second, unlinked copy of the same screen) is NOT bound: it keeps its sample form and the generic "Demo data" badge (bind one contract per concept).

**Permission:** the owner chose "create them and KEEP them active". **Records created (all ACTIVE, none deleted):** curl run: #15 (named `5`, see the incident), #16, #17, #18, #19 (`SMOKE-1793450287-create-A/B/A(dup)/C`); UI runs: #20 (`SMOKE-1793450412-ui-A`, from the first UI run, which stopped on a test bug after creating it), #21 `SMOKE-1793450519-ui-A` (ADMIN, every field), #22 `SMOKE-1793450519-ui-B` (SALES, name only). Eight in total.

**INCIDENT (my mistake again, small):** curl case 7 sent `display_name: 5` (a JSON number) expecting a 400. The server coerced it to the text "5" and created company #15. The script now flags any case that was expected to be rejected and answered 201 ("!!! UNEXPECTED CREATE"); that is how it was caught. Lesson (same as the create-user incident): never assume the server rejects; make rejection cases impossible to succeed or accept that they might create a record.

**Step 1, schema (re-fetched):** `POST /api/v1/companies/company/create/`, body `CreateCompany`: `display_name` (required, max 255), `entity_kind` (COMPANY|BRAND|BOTH|UNRESOLVED, nullable), `primary_domain` (max 255, nullable), `country_code` (`^[A-Za-z]{2}$` or empty, nullable), `owner_id` (integer >= 1, nullable, must be an ACTIVE user), `external_ref` (max 255, nullable). Responses 201/400/401/403/404/409, body `CompanyResponse`. The identity confidence, merge target and creator are system-set.

**Step 4, backend (`docs/smoke/company-create-curl.sh`, 24 cases):**
- 401 with no token and with a garbage bearer. 400 for: `{}` and a missing name (`This field is required.`), empty name (`may not be blank`), null name (`may not be null`), 256-character name, domain or external reference (`Ensure this field has no more than 255 characters.`), `entity_kind` BOSS and lowercase `company` (`"BOSS" is not a valid choice. Allowed values: COMPANY, BRAND, BOTH, UNRESOLVED`), country `USA` and `U1` (`This value does not match the required pattern.`), `owner_id` 0 (`>= 1`), 999999 (`No active user has this id`) and `abc` (`A valid integer is required.`), a body that is not JSON, a JSON list (`non_field_errors`), and a name of only spaces.
- **Whitespace and coercion:** surrounding spaces in `display_name` are trimmed by the server; a JSON number 5 is accepted as the text "5" (case 7, the incident).
- **Created:** ADMIN with every field (lowercase `de` stored as `DE`; injected `identity_confidence`, `merged_into_id`, `created_by_id` and `company_id` were IGNORED: `createdById` = the caller, confidence null, id assigned by the server). SALES with only a name: `entityKind` UNRESOLVED, everything else null. MANAGER with the SAME name as case 21: 201, so **duplicate names are allowed** (no 409). SALES with explicit nulls and `""` for the optional fields: 201, all stored as null.
- **All three roles can create (201).** 403 and 409 were never observed.

**Step 6, UI (`docs/smoke/company-create-ui-smoke.cjs`, own dev server on 5174): 26 of 26 passed** (the first run stopped on two bugs in MY test/wording, below).
- REAL entry: the Companies list's "Add company" opens `/company-new`; no generic Demo badge; none of the sample-only fields remain; the form has exactly six controls and the owner offers only "Unassigned" and "Me".
- REAL, rejected on the screen with NO request: empty form, a name of only spaces, a 256-character name, a domain that is a web address (`https://x.com/a`), a domain with a space, country `U1`, country of one letter, a 256-character external reference. The country box takes at most two letters; a valid code shows its country ("Germany"); Cancel returns to the list and sends nothing.
- REAL, ADMIN with every field (`SMOKE-1793450519-ui-A`): ONE POST with a bearer; the body is exactly `{display_name (trimmed), entity_kind BRAND, primary_domain (trimmed), country_code FR (capitalised), owner_id (the signed-in user), external_ref}`; it lands on `/company?id=<new id>` with "Company created." and the header matches the stored record (France, Brand, domain, owner, reference); a reload drops the note; the company is found in the Companies list.
- REAL, SALES with the name only: the body holds ONLY `display_name`; stored as Unresolved, no domain/country/owner; the header reads Unknown/Unassigned; the stored creator is the SALES user.
- SIM (stand-in; proves UI logic, NOT the server): 400 field errors appear next to display_name and country_code with no red banner and the typed values kept; a 400 on owner_id shows next to the owner box; a 500 shows a generic message, raw text never appears, values kept, button usable again; a 403 shows the message and keeps the values; an unreachable server shows the friendly message AND "If you are not sure it was saved, look in the Companies list before trying again" (a retry could create a duplicate; the API has no idempotency key); a double click sends ONE request and the button reads "Saving…" and is disabled while pending.
- Console never printed a password or token. Regression: `companies-list-ui` 18/18, `company-detail-ui` 20/20, `company-contacts-ui` 24/24.

**Test/wording bugs fixed (none were app bugs):** (1) my own hint quoted the old sample company (`westfieldhome.com`), which tripped the "no sample names" scan, so the examples now use `example.com`; (2) the Companies list's search box has no `type="search"` (selected by its aria-label instead).

**Design decisions:**
- The sample form's Industry, Company size, City, HS code, Target product, Notes, LinkedIn and the "Save & enrich" button are gone: the API has no such fields and no enrichment endpoint. Nothing pretends to save them.
- **Owner:** the API has no user-list endpoint, so the screen cannot offer a picker. It offers "Unassigned" or "Me" (the signed-in user). Picking any other owner needs a user list from the backend.
- **Country** is a two-letter code box with the country name shown as a hint (no invented country list). **Type** (entity kind) is optional ("Not set" = saved as Unresolved).
- **Domain rule is screen-only:** the server accepts any text up to 255 characters; the screen refuses anything with a space or "/" because a pasted web address is never a primary domain.
- Duplicate names are allowed by the server, so the form does not warn about them.
- After a save the app opens the new company's page with a one-time "Company created." note (router state, dropped from the history entry on arrival).

**Not verified:** a 403 or 409 from the server (never returned); a user who is deactivated after login being named as owner (the 400 path is covered by a stand-in only); the mobile layout of the form; very long names in the Companies list and header.
**Backend notes for the owner:** a number is accepted as `display_name` and stored as text; duplicate company names are allowed; no user-list endpoint exists, so the owner cannot be chosen.

**Changed:** new `src/components/CompanyNewForm.jsx`, `docs/smoke/company-create-curl.sh`, `docs/smoke/company-create-ui-smoke.cjs`; `src/api/companies.js` (`createCompany`), `src/page-content/company-new.html`, `src/App.jsx` (`company-new` panel), `src/boundPages.js`, `src/components/CompanyHeader.jsx` (one-time "Company created." note).
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan below.
**Proposed commit:** `feat(companies): bind Add company to companies/company/create/`

## 2026-11-01: GET companies/contact/get/ — status: BOUND (the contact-detail screen)

**Scope:** the `contact-detail` screen (`/contact-detail?id=<contactId>`). Read-only; **no test data was created** (it reads the owner-kept contacts 1 to 12).

**Step 1, schema (re-fetched, YAML at `/api/schema/`):** `GET /api/v1/companies/contact/get/`, required `contact_id` (integer), optional `values` (comma-separated fields), bearer, answers 200/400/401/403/404/409, body `ContactResponse` -> `Contact` (22 fields, same as the list). **The schema now has 45 paths** (43 yesterday): the two new ones are `notes-actions/engagement/get` and `notes-actions/timeline/get_all`. Not verified, not bound.

**Step 4, backend (`docs/smoke/contact-get-curl.sh`, 20 GET requests, ADMIN/MANAGER/SALES):**
- No token 401; garbage bearer 401 (nested `{detail, code, messages}`); `contact_id` missing 400 `This field is required.`; `abc`, `1.5`, `1 OR 1=1` 400 `A valid integer is required.`; `0` and `-1` 400 `Ensure this value is greater than or equal to 1.`
- `99999999999999999999` (huge) and `999999` (never existed): clean 404 `Contact not found` for all three roles.
- `values=nonsense` is validated BEFORE the lookup (400 `Unsupported column name: nonsense` even for a missing contact). `values=contactId,fullName` returns just those two fields.
- `contact_id` repeated: the LAST value wins (`?contact_id=999999&contact_id=1` returned contact 1). The screen only ever sends one.
- Contact 4 (the one with `<b>bold</b>` in its name, `jobTitle`/`influenceLevel`/`linkedinUrl` null): 200 for ADMIN, MANAGER and SALES, identical.
- **Not testable without writing data:** a contact that is deactivated, and a contact whose company is deactivated (the schema says it answers 404). The kept data is active on purpose.

**Step 6, UI (`docs/smoke/contact-detail-ui-smoke.cjs`, own dev server on 5174): 27 of 27 passed** (one earlier failure was a wrong selector in MY test: the scoped notice is nested, so `.page > .alert-warning` found none; the app was right and the check now counts `.page .alert-warning` = 1).
- REAL, all 12 kept contacts compared field by field with a direct API call: name, "title · company" (company is a link to `/company?id=14`), status badge ("User-provided"), `mailto:` (or "Unknown" when there is no email: contacts 5 and 10), phone (or "Unknown": 3, 6, 9, 12), safe LinkedIn link with `rel="noopener noreferrer"` (or "Unknown"), preferred channel, seniority, department, buying role, influence, data origin ("User entered"), external reference, confidence ("Unknown"), last verified ("Unknown"), added and updated dates, Do-not-contact. For the two flagged contacts (3 and 8): red "Do not contact" badge, a red note, and a DISABLED "Start follow-up" button; the others have an active link to `/followup-new`. Edit is disabled for all (not connected).
- REAL: one request per open, `contact/get?contact_id=<n>` and nothing else, with a bearer token (after a full reload the session is restored first). `<b>bold</b>` in a name is shown as text. Switching to another contact refetches.
- REAL links, both ways: the company name in the hero opens that company; a name in the company page's Contacts card and a name in the Contacts list both open that contact's detail; the "Contacts" back link returns to the list.
- REAL not found / invalid: `id=999999` shows "This contact was not found..." with a back button, no red alert, timeline hidden. `abc`, `0`, `1.5`, the 20-digit id, `1 OR 1=1` and no id each show a message and send NO request.
- SIM (a stand-in for contact/get only; proves UI logic, not the server): a 500 shows a generic error with "Try again" and "Back to contacts", raw server text never appears, the timeline sample stays hidden, and "Try again" recovers to the real contact; unreachable server friendly message; "Loading contact…"; a hostile name/company are text, a stored `javascript:` LinkedIn URL is plain text with no link and no script ran; unrecognised enum values and an unrecognised status read "Unknown" (no sixth label); a non-email stays plain text; a missing company reads "Unknown" without a link; CONFLICTING reads "Conflicting"; a numeric confidence shows as a bare number.
- REAL: SALES sees the same contact. The console never printed a password or token.
- Regression: `contacts-list-ui` 18/18, `company-contacts-ui` 24/24, `company-detail-ui` 20/20 (the first two now cover the new name links implicitly: their selectors still match).

**Design decisions:**
- The screen is PARTLY bound and listed in `BOUND_PAGES` like `company`: the engagement timeline is still sample data (James Davis's three events). It sits in `#contactDemoSections`, hidden until a contact loads, under a scoped notice ("The engagement timeline below is a sample..."). It goes away when `notes-actions/timeline` / `engagement` are bound.
- The sample hero (the "DECISION MAKER" label, "VP Procurement · Westfield Home · United States", the sample email/phone) is gone. The API has no country for a contact, so none is shown. The eyebrow reads "CONTACT" because a role label would be a guess.
- Three real cards instead of one: Contact details, Role, Record. Every field the API returns is shown; none is invented.
- **"Start follow-up" is disabled for a Do-not-contact person.** It still goes to the demo follow-up screen for everyone else (that screen is sample data and does not carry the contact yet).
- A stored LinkedIn value that is not an http(s) URL is shown as plain text, never as a link.

**Not verified:**
- A contact in a deactivated company and a deactivated contact (need a write), and the 403/409 the schema lists (the API never returned them).
- The other four verification statuses, a real `confidence` value and `lastVerifiedAt` on real data (the API cannot create them yet).
- A contact with every field set to its longest value, and the mobile layout of the hero and cards.
- `values` is not used by the screen (it always needs the whole contact).

**Changed:** new `src/components/ContactDetail.jsx`, `docs/smoke/contact-get-curl.sh`, `docs/smoke/contact-detail-ui-smoke.cjs`; `src/api/contacts.js` (`fetchContact`), `src/page-content/contact-detail.html`, `src/App.jsx` (`contact-detail` panel), `src/boundPages.js`, `src/components/ContactsPanel.jsx` and `src/components/CompanyContactsCard.jsx` (names link to the detail).
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(contacts): bind the contact detail to companies/contact/get/`

## 2026-11-01: company page "Contacts" card — second screen on GET companies/contact/get_all/ (company_id) — status: BOUND

**Scope:** the SAME endpoint as the Contacts list, called with `company_id`, for one card on the company page. No new API code except passing `companyId`; no new backend behaviour; **no new test data was created** (it reads the owner-kept company 14 and its 12 contacts).

**Step 4, backend:** covered by the Contacts-list curl run (`company_id` cases): a missing or deactivated company is a 404 "Company not found", `abc` and `0` are 400. With real data (`docs/smoke/company-contacts-ui-smoke.cjs` compares with direct API calls): `company_id=14&page_num=1&limit=5` returns 5 of 12.

**Step 6, UI (`docs/smoke/company-contacts-ui-smoke.cjs`, own dev server on 5174): 24 of 24 passed** after fixing four bugs in my own test (below).
- REAL (company 14, 12 contacts): opening the company sends `company/get` AND exactly ONE `contact/get_all?company_id=14&page_num=1&limit=5` with bearer; the card shows the 5 contacts the API returns, in the API's order, with "12 in total", "Showing 1–5 of 12", "Page 1 of 3"; each contact (name, "title · buying role", `mailto:`, a safe LinkedIn link with `rel="noopener noreferrer"`, the "User-provided" badge, Do-not-contact) equals the API; Next requests `page_num=2` then 3 (last page 2 contacts, Next disabled), Previous returns; across the three pages the red "Do not contact" badge appears on exactly the two contacts the API flags (Person 03 and 08); a reload restores the session and the card; SALES sees the same 12.
- REAL, not found or invalid: a company that does not exist makes the contacts request answer 404, which the card shows as quiet plain text inside the (hidden) section: no red alert anywhere; an invalid link (`abc`) sends NO contacts request and shows no card.
- SIM (stand-in for the contact list only; the company is the real one): a company with no contacts reads "No contacts for this company yet." with no pager; a 500 shows a generic error with "Try again" INSIDE the card while the company header stays, raw server text never appears, and "Try again" recovers to the real contacts; unreachable server: friendly message; "Loading contacts…"; a hostile name is text, a stored `javascript:` LinkedIn URL is not a link, no script ran; missing values read "Unknown", an unrecognised status reads "Unknown" (no sixth label), an address that is not an email stays plain text, CONFLICTING reads "Conflicting"; switching to another company (`?id=15`) re-requests with the new `company_id` and starts on `page_num=1` instead of keeping page 2 of the old company; a 400 "page number too large" returns to page 1.
- Regression: `contacts-list-ui` 18/18 (its REAL empty-database part is skipped because the database holds the owner-kept data; the stand-in and role checks run), `company-detail-ui` 20/20 (its notice-wording check updated). The real-data scripts that CREATE records were deliberately not rerun.

**Design decisions:**
- **Titled "Contacts", not "Key contacts".** The API has no ranking of important contacts, so "Key contacts" would imply a selection that does not exist. The card lists every active contact of the company, 5 per page, with the real total.
- The scoped notice on the company page was reworded to say exactly what is real: "The scores, AI brief, 144-field profile, evidence and source coverage on this page are samples about a different company and are not connected yet. Only the header above and the Contacts card come from the server."
- The card sits inside the sample sections, which stay hidden until the company has loaded; so a missing company shows no contacts card.
- The sample people (James Davis, Sarah Miller) were removed from the page markup. NOTE: the demo 144-field profile grid is built by a script (`buildCompanyProfile` in `src/App.jsx`) and still contains those names as sample values; it remains under the notice until the `dictionary`/`profile` endpoints are bound.
- Shared `EmailLink`/`LinkedInLink` (`src/components/ContactFields.jsx`) now serve both the Contacts list and this card.

**Test bugs fixed on the way (none were app bugs):** (1) the request parameters were compared as JSON strings in a different key order; (2) "go to the same URL" does not remount the card, so a stale card state was reused (I used a reload for fresh mounts); (3) company 15 does not exist, so its section is correctly hidden and the card inside could not be clicked (the stale-page scenario now runs on the real company); (4) my own "use reload" edit was too greedy and also rewrote the SALES step's navigation into a reload of `/dashboard`.

**Not verified:**
- A company whose contacts include the other four verification statuses, or a contact with a real `confidence` or `lastVerifiedAt` (the API cannot create them yet).
- Companies with MANY contacts (the real one has 12), and the mobile layout of the card.
- Opening a contact from the card (`contact-detail` is not bound, so names are not links).

**Changed:** new `src/components/CompanyContactsCard.jsx`, new `src/components/ContactFields.jsx`; `src/components/ContactsPanel.jsx` (uses the shared link components), `src/page-content/company.html` (sample card replaced by `#companyContactsRoot`, notice reworded), `src/App.jsx`, `docs/smoke/company-detail-ui-smoke.cjs` (notice wording), `docs/smoke/company-contacts-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(companies): show the company's real contacts on the company page`

## 2026-11-01: GET companies/contact/get_all/ — status: BOUND (the Contacts list; the company page's "Key contacts" card is still sample data)

**Scope:** this one endpoint, read-only, for the `contacts` screen. The "Key contacts" card on the company page uses the same endpoint with `company_id`; it is NOT bound yet (next step). `contact/get|create|update|delete` are not bound.

**Schema (re-fetched):** it now lists 43 paths: besides `auth/*` and `companies/*` also `dictionary/*`, `evidence/*`, `notes-actions/*` (notes, actions, suggestions), `profile/*`, `research/gap`. Those slices have landed; none verified or bound. `GET /api/v1/companies/contact/get_all/`, bearer required. Query: `page_num` (default 1), `limit` (default 10, 1 to 100), `search_key` (name), `company_id`, `filter_key` + `filter_value` (ONE pair: companyId, seniority, department, buyingRole, influenceLevel, preferredChannel, dataOrigin, doNotContact), `sort_by` (contactId, fullName, jobTitle, seniority, createdAt, updatedAt) + `sort_order`, `from_date`/`to_date` (DD-MM-YY), `values`. Response `data` = `ContactPage {presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Contact[]}`; `Contact {contactId, companyId, companyName, fullName, jobTitle, seniority, department, buyingRole, influenceLevel, email, phone, linkedinUrl, preferredChannel, dataOrigin, externalRef, doNotContact, verificationStatus, confidence, lastVerifiedAt, createdById, createdAt, updatedAt}`.

**Step 4, backend only, READ-ONLY (`docs/smoke/contacts-list-curl.sh`, 32 GETs, zero contacts at the time):**
- ADMIN, MANAGER and SALES all get 200 with an empty page; no token and a garbage bearer: 401.
- Same paging contract as companies: `limit` 0/101/abc and `page_num` 0 are 400s; `page_num=999` on the empty list is a 400 "greater than maximum available limit"; **`page=2` is silently ignored** again.
- `company_id`: a missing id and the deactivated SMOKE company 7 give 404 "Company not found"; `abc` and `0` give 400.
- Filters are loose: `filter_value=NOPE` for an enum field is a 200 (empty); a `filter_key` alone or a `filter_value` alone is silently ignored (200); `filter_key=notAKey` and `values=nonsense` give 400 `Unsupported column name`; `sort_by=email` (not a documented sort field) is accepted (200). `sort_order=sideways` is a 400; `from_date` must be DD-MM-YY.
- **BACKEND BUG:** `filter_key=doNotContact&filter_value=maybe` returns **HTTP 500** with the raw Django text in `error`: `["['“maybe” value must be either True or False.']"]` (request id `0ef4241ed9c24a3c9b525dc88137d88f`). It should be a 400, and it leaks an internal message. The UI offers only true/false so it cannot trigger it.

**Step 6, UI. Three scripts, each labelled by what it can prove:**
1. `docs/smoke/contacts-list-ui-smoke.cjs` (own dev server on 5174): **33 of 33** while the database was empty. REAL: exactly one `GET …/contact/get_all/?page_num=1&limit=10` with bearer; "There are no contacts yet." and count 0; the sample people (James Davis, Sarah Miller, Nordic Nest, Maison Moderne) are gone; debounced search (ONE request); Clear filters; choosing a filter field alone sends nothing, choosing a value sends `filter_key`+`filter_value` together, switching the field drops the old value (never a stale pair), the "Contact permission" filter offers only true/false; page size; "Loading contacts…"; stubbed 500 and unreachable server with a working "Try again"; MANAGER and SALES. SIM (stand-in, 23 fabricated contacts): **the five verification statuses each show their own label AND style (Verified green, User-provided blue, Inferred purple, Unverified grey, Conflicting red), and a missing or unrecognised status reads "Unknown" (grey), never a sixth label**; a hostile name is text; a stored `javascript:` LinkedIn URL is not a link while an https one opens with `rel="noopener noreferrer" target="_blank"`; an address that is not an email stays plain text while a real one is a `mailto:` link; null values read "Unknown"; only `doNotContact=true` shows the red "Do not contact" badge; enums read as words; the company links to `/company?id=…`; paging, sorting (resets to page 1, flips asc/desc, `aria-sort`), filter from a later page returns to page 1, and a 400 "page too large" recovers on page 1.
2. `docs/smoke/contacts-list-real-smoke.cjs`: **26 of 26 against real data**, with the owner's permission (asked; answer: yes, 1 company + 12 contacts, **and do NOT deactivate or delete them, the owner will check them**). It created `SMOKE-1793442974698-contacts` (company id 14) and 12 contacts `SMOKE Person 01 … 12` (ids 1 to 12), then compared the UI with direct API calls ("ground truth"): the counter (12), page 1 (10 rows in the API's order) and page 2 (2 rows), the range text, EVERY cell of every row (name, job title, company name and link, buying role plus seniority and department, email and its `mailto:`, phone, the status badge, Do-not-contact, confidence, source, date, LinkedIn link), sorting by Person, Role (seniority) and Added in both directions, eight real filters (seniority VP and C_LEVEL, buying role, department, influence, preferred channel, Do not contact true and false), a precise name search, a stored name with markup (`<b>bold</b>`) shown as text, the company link opening the bound company detail with that company's name, and SALES seeing the same 12.
3. Regression after the shared-code changes (`SortHeader` moved to `listParts.jsx`, new CSS pills, `App.jsx`): `companies-list-ui` 18/18 and `contacts-list-ui` 18/18 (both skip their REAL empty-database checks because the database now holds the owner-kept data; the stand-in and role checks still run), `company-detail-ui` 20/20, `login-ui` 21/21.

**Real values worth knowing:** every contact created through the API is stamped `verificationStatus = USER_PROVIDED` and `dataOrigin = USER_ENTERED` (the schema says a person cannot set them); `confidence` and `lastVerifiedAt` are `null` (system-set), so Confidence reads "Unknown" and its scale is still undocumented. So the other four statuses can only be seen with the stand-in until the research/evidence slices produce them.

**Screen decisions (they remove sample content):** the columns Country, Category/Role, Source (as sample text), Score and Stage have no equivalent: Country and Score and Stage were removed; Category/Role became the real buying role + seniority + department; Source became the real data origin; Status became the real verification badge; added Company (link), Email, Phone, Confidence, Added. The sample "Filter"/"Export" buttons were removed (no source for export). The filter control is ONE field + value because the API accepts one pair. "Add contact" still opens the sample form (not bound).

**Added this turn:** `StatusBadge` (the five statuses, "Unknown" otherwise; each with a text label so colour is never the only signal), `src/format/contact.js` (enum labels, `safeUrl`, email shape), `src/components/listParts.jsx` (shared `SortHeader` and `Pager`), CSS classes `pill-grey` and `pill-red`.

**Not verified:**
- The other four verification statuses on real data (the API cannot create them yet); the real scale of `confidence`.
- `company_id`, `from_date`/`to_date`, `values` and the `dataOrigin`/`companyId` filters through the UI (not offered), and sorting by `jobTitle`/`updatedAt`/`contactId` (not exposed).
- A contact whose company is deactivated (the server hides it); very large lists; the mobile layout.
- A contact opening its own detail (`contact-detail` is not bound).

**LEFT ACTIVE ON PURPOSE (the owner will check them):** company id 14 `SMOKE-1793442974698-contacts` and contacts ids 1 to 12 `SMOKE Person 01 … 12` (Do-not-contact: #3 Person 03 and #8 Person 08; #4's name contains `<b>bold</b>`; #5 and #10 have no email, #3/#6/#9/#12 have no phone, odd ones have a LinkedIn link). **Because the database is no longer empty, the "REAL: empty database" sections of `companies-list-ui-smoke.cjs` and `contacts-list-ui-smoke.cjs` now detect that and skip themselves** (the stand-in and role checks still run; the real-data suites cover the non-empty case). Still stored but deactivated: 13 earlier SMOKE companies, plus the three leftover users.

**Changed:** new `src/api/contacts.js`, `src/components/ContactsPanel.jsx`, `src/components/StatusBadge.jsx`, `src/components/listParts.jsx`, `src/format/contact.js`; `src/components/CompaniesPanel.jsx` (uses the shared `SortHeader`), `src/page-content/contacts.html`, `src/boundPages.js` (`contacts`), `src/App.jsx`, `src/styles/react-app.css`; `docs/smoke/contacts-list-{curl.sh,ui-smoke.cjs,real-smoke.cjs}`; `docs/smoke/companies-list-ui-smoke.cjs` (non-empty tolerance).
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(contacts): bind the Contacts list to companies/contact/get_all/ and add StatusBadge`

## 2026-10-31: GET companies/company/get/ — status: BOUND (header of the company detail; the rest of the page is still sample data)

**Scope:** this one endpoint, read-only, for the HEADER of the `company` screen. The sections below it (scores, AI brief, key contacts, 144-field profile, evidence, source coverage) have no source in this endpoint and stay sample data, now labelled. `company/create|update|delete` and `contact/*` are not bound.

**Schema (re-fetched):** `GET /api/v1/companies/company/get/`, bearer required, query `company_id` (required integer) and optional `values` (comma-separated fields). Returns the 14-field `Company`. "Get one active company."

**Step 4, backend only (`docs/smoke/company-get-curl.sh`, read-only GETs, no active company existed yet):** no token and a garbage bearer: 401. `company_id` missing: 400 `{"company_id":["This field is required."]}`; `abc` and `1.5` and `1 OR 1=1`: 400 "A valid integer is required."; `0` and `-1`: 400 "Ensure this value is greater than or equal to 1."; the huge id `99999999999999999999`: a clean **404** (not a 500). A never-existing id and a deactivated company give the **identical** 404 `{"message":"Company not found","error":["Company not found"]}`, so the two cannot be told apart. ADMIN, MANAGER and SALES get the same answers. `values=nonsense` is validated before the lookup (400 `Unsupported column name: nonsense` beats a 404).

**Step 4 with a real company (`docs/smoke/company-detail-real-smoke.cjs`, the owner approved ONE test company):** created `SMOKE-1793436013937-detail` (id 13: kind BOTH, JP, a domain, owner 1, an external ref). ADMIN gets 200 with the same values the create call returned and exactly the 14 documented fields; MANAGER and SALES get the same company; `values=companyId,displayName` returns only those two fields; `values=nonsense` is a 400. Real values: `identityConfidence` and `identityResolvedAt` are `null` (system-set, not settable), `ownerName` is "Admin", `mergedIntoId` is `null`. After `DELETE company/delete/` (200) the same GET answers 404.

**Step 6, UI:**
1. `docs/smoke/company-detail-ui-smoke.cjs` (own dev server on 5174): **20 of 20**. REAL (backend): an id that does not exist sends ONE `GET …/company/get/?company_id=999999` with bearer and shows "This company was not found" with a "Back to companies" link; the sample header ("Westfield Home") is gone and there is no heading; on that page the sample sections and their notice are hidden; a missing id ("No company selected.") and invalid ids (`abc`, `0`, `-1`, `1.5`, `1e3`, blank, 20 digits, leading zeros) send NO request and show "not a valid company link"; "Loading company…"; a stubbed 500 and an unreachable server show a friendly error with "Try again" (raw text never appears) and "Try again" recovers; SALES and MANAGER get the same answers. SIM (stand-in backend): full rendering (name, "🇩🇪 Germany · Both · domain", initials, the six facts), hostile name as text, missing values read "Unknown"/"Unassigned", unknown kind reads "Unknown", a merged company shows a note linking to the target and following the link loads it, Edit is disabled, Start follow-up links to `/followup-new`, exactly one scoped "Demo data below" notice.
2. `docs/smoke/company-detail-real-smoke.cjs`: **15 of 16 passed, then the one failing assertion was corrected without a rerun** (see below). Real company, opened from the Companies list via its View button: the URL is `/company?id=13`, ONE GET with `company_id=13` and bearer; heading equals the name; subtitle "🇯🇵 Japan · Both · smoke-1793436013937.example.jp"; the six facts equal the API (confidence Unknown, resolved Unknown, owner Admin, external reference EXT-1793436013937, added and last updated 10/31/2026); the sample sections appear below exactly one scoped notice; a reload (session restored) shows the same company; SALES opens the same company and sees the same header. After deactivation the same link shows "This company was not found" and hides the sample sections. Console: no password or token text.
   **The failing assertion:** it expected the avatar initials "ST" (copied from the stand-in test); the name `SMOKE-1793436013937-detail` is one word, so the rule (first letter of up to two words) gives "S", and the captured page text shows exactly "S COMPANY SMOKE-…". The script now computes the expectation from the name. It was not rerun because a rerun would create another leftover company only to re-assert one letter; treat that single assertion as observed-by-text, not re-run.
3. Regression after the shared-formatting refactor (`src/format/company.js` used by the list and the detail): `companies-list-ui` 34/34 (after updating check 11, whose old expectation of the generic "Demo data" badge on `/company` no longer describes a screen that now has its own server header; the View link itself still opens `/company?id=…`), `login-ui` 21/21.

**Design decisions:**
- The sample sections stay hidden until a company has loaded, so "Westfield" sample data never appears under "not found", an error, or a loading state. They sit under one scoped notice: "Only the header above comes from the server …". The generic page badge is not used on this screen (`company` is in `BOUND_PAGES`, whose comment now says "fully or partly connected, labelling its own demo content").
- Edit is shown but disabled with a tooltip (writes are not bound). The eyebrow changed from "PROSPECT PROFILE" to "COMPANY" because a prospect is a company in the funnel and this API has no funnel data.
- Display helpers (market flag, kind labels, owner, dates, initials) moved to `src/format/company.js` so the list and the detail cannot drift apart.
- The id from the URL must match `^[1-9]\d{0,14}$`; anything else is never sent to the server.

**Not verified:**
- A real company that has been merged (`mergedIntoId`), has an identity confidence/resolved date, or has no owner: only through the stand-in (the real test company had none of these).
- The back button between two companies, very long names, and the mobile layout.
- Editing, following up, and every sample section below the header (not bound).
- Whether a non-owner SALES user is ever refused on read (all roles can read).

**Left in the database:** 13 deactivated companies in total: `SMOKE-1793434790130-01 … -12` and `SMOKE-1793436013937-detail` (soft delete: invisible to every read, still stored), plus the three leftover users already listed.

**Changed:** `src/api/companies.js` (`fetchCompany`), new `src/components/CompanyHeader.jsx`, new `src/format/company.js`, `src/components/CompaniesPanel.jsx` (uses the shared helpers), `src/page-content/company.html` (header mount, scoped notice, hidden sample container), `src/boundPages.js` (`company`), `src/App.jsx` (`company` panel), `docs/smoke/company-get-curl.sh`, `docs/smoke/company-detail-ui-smoke.cjs`, `docs/smoke/company-detail-real-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(companies): bind the company detail header to companies/company/get/`

## 2026-10-31: GET companies/company/get_all/ — status: BOUND (first endpoint of the companies slice)

**Scope:** this one endpoint, read-only, for the Companies list screen. `company/get`, `create`, `update`, `delete` and the whole `contact/*` group are NOT bound. The schema now lists 10 companies paths (S9 landed).

**Schema (re-fetched):** `GET /api/v1/companies/company/get_all/`, bearer required. Query: `page_num` (default 1), `limit` (default 10, 1 to 100), `search_key` (name, domain, aliases), `country_code` (two letters), `entity_kind` (COMPANY|BRAND|BOTH|UNRESOLVED), `owner_id`, `filter_key`/`filter_value`, `sort_by` (a Company field name) + `sort_order` (asc|desc), `from_date`/`to_date` (**DD-MM-YY**), `values`. Response: `data` = `CompanyPage {presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Company[]}`; `Company {companyId, displayName, entityKind, primaryDomain, countryCode, identityConfidence, identityResolvedAt, ownerId, ownerName, externalRef, mergedIntoId, createdById, createdAt, updatedAt}`. Deactivated companies are never listed.

**Step 4, backend only, READ-ONLY (`docs/smoke/companies-list-curl.sh`, 26 GETs; the database held ZERO companies at this point):**
- ADMIN, MANAGER and SALES all get 200 with an empty page `{"data":[],"presentPage":1,"totalPage":1,"totalCount":0}` (no role restriction on reading). No token and a garbage bearer: 401.
- Validation (400, `error` is a field map): `limit=0` "greater than or equal to 1", `limit=101` "less than or equal to 100", `limit=abc` "A valid integer is required.", `page_num=0` "greater than or equal to 1", **`page_num=999` "The given page number is greater than maximum available limit"** (so a page that no longer exists is an error, not an empty page), `country_code=USA` "does not match the required pattern", `entity_kind=NOPE` `"NOPE" is not a valid choice. Allowed values: COMPANY, BRAND, BOTH, UNRESOLVED`, `sort_order=sideways` not a valid choice, `from_date=2026-12-31` "Date has wrong format. Use one of these formats instead: DD-MM-YY." (and `31-12-26` is accepted).
- Unsupported column names are a plain string list, not a field map: `sort_by=notAField` and `values=nonsense` -> `error:["Unsupported column name: …"]`.
- **Deviation:** the page parameter is `page_num`. `page=2` is silently ignored (200, page 1), so using the prompt's name looks like it works while never paging.

**Step 6, UI. Two scripts, each labelled by what it can prove:**
1. `docs/smoke/companies-list-ui-smoke.cjs` (own dev server on 5174): **34 of 34**. REAL checks against the empty backend: exactly one `GET …/get_all/?page_num=1&limit=10` (no `page`, no sort params) with bearer; the empty state "There are no companies yet." and count 0; the sample rows and figures are gone and the bound screen has no Demo badge while an unbound screen (dashboard) has one; search typing sends ONE debounced request; "No companies match these filters." with a working Clear filters; one letter of a country code sends nothing, `us` sends `country_code=US`, digits are rejected; Kind and page size send `entity_kind` and `limit` and reset to page 1; "Loading companies…"; a stubbed 500 and an unreachable server show a friendly error with a working "Try again" (the raw server text never appears); MANAGER and SALES both open the list. SIM checks (a stand-in backend with 23 fabricated companies, proving UI logic only): 10 rows per page, range and page text, Next/Previous, last page disables Next, sorting resets to page 1 and flips asc/desc with `aria-sort`, filters from a later page go back to page 1, a hostile name renders as text, nulls read "Unknown"/"Unassigned" (never 0 or blank), an unknown kind reads "Unknown", and a 400 "page number too large" recovers by itself on page 1, View opens `/company?id=…`.
2. `docs/smoke/companies-list-real-smoke.cjs`: **23 of 23 against real data**, with the owner's explicit permission (asked, answered "Yes, create 12 and deactivate them"). It created 12 companies `SMOKE-1793434790130-01 … -12` through the API (setup only), compared the UI with direct API calls ("ground truth") for: the counter (12), page 1 (10 rows in the API's order) and page 2 (the remaining 2), "Showing 1–10 of 12" / "Showing 11–12 of 12", Previous/Next states, every cell of every row (domain, kind, market, identity confidence, owner, date), sorting by Company, Added and Market in both directions, Kind=Brand, Country=DE, both together, a precise name search, and a domain search; a stored hostile name (`<img onerror>`) shown as text; View opens `/company?id=<that id>`. It then deactivated all 12: they vanish from the list (API totalCount 0), and `GET company/get` of one now returns 404 "Company not found". The scratch file with the ids is removed only after all 12 are deactivated.

**Real values worth knowing:** `identityConfidence` was `null` for every created company (the system sets it, create cannot), so the column reads "Unknown" until something fills it; its scale (0 to 100?) is therefore still unknown, which is why it is shown as a bare number. `ownerName` is `null` when there is no owner. `nextPageUrl` is an **absolute URL to the backend host** (`http://127.0.0.1:8000/api/v1/…?page_num=2`), so the UI builds its own requests from `page_num`/`limit` and never follows it. `previousPageUrl` is absent on page 1.

**Screen decisions (recorded because they remove sample content):** the columns Category, Contacts, Trade records and Score and the cards "Verified domains", "Decision makers" and "Countries" have no source in this API and were removed rather than invented; "Total companies" became a live count ("Matching companies" when filtered); the "All markets" and "All scores" selects became a real country-code box and a Kind select; added columns Kind, Identity confidence, Added. The "Add company" button still opens the sample create form (not bound).

**Also added this turn:** every screen that is not yet connected to the server now shows a visible **"Demo data"** badge (`src/boundPages.js`: `BOUND_PAGES = companies, settings`). Add a page name there in the same change that binds it.

**Not verified:**
- Anything about `owner_id`, `filter_key`/`filter_value`, `from_date`/`to_date` and `values` through the UI (only through curl, on an empty list).
- Sorting by columns the UI does not expose (`entityKind`, `ownerId`, `updatedAt`, `companyId`).
- Identity confidence semantics (no real value exists yet) and how aliases are searched (the schema mentions them; there is no alias field in `Company` and no way to create one yet).
- Large lists (hundreds of pages), slow-network behaviour beyond the 900 ms delay, and the mobile layout.
- Real 403 on read (no role is refused today).

**Left in the database:** 12 deactivated companies `SMOKE-1793434790130-01 … -12` (soft delete: invisible to every read, still stored), in addition to the three leftover users already listed.

**Changed:** new `src/api/companies.js`, new `src/components/CompaniesPanel.jsx`, new `src/boundPages.js`, `src/page-content/companies.html` (header + `#companiesRoot`), `src/api/client.js` (a cancelled request is not reported), `src/App.jsx` (`companies` panel; Demo data badge on unbound screens), `docs/smoke/companies-list-curl.sh`, `docs/smoke/companies-list-ui-smoke.cjs`, `docs/smoke/companies-list-real-smoke.cjs`.
**Regression:** after the shared-code changes (`PageView` badge, client cancel handling): `login-ui` 21/21, `me-ui` 17/17, `password-ui` 21/21 (MANAGER password restored, temp file gone), `usercreate-ui` safe mode 18/18.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(companies): bind the Companies list to companies/company/get_all/ and mark demo screens`

## 2026-10-31: POST auth/register/ — status: BOUND

**Schema (re-fetched):** `POST /api/v1/auth/register/`, public (no security), body `{email (max 254), name (max 255), role (default SALES), password (max 128)}`, **202** `{status, message}` with no `data`. "Open to anyone. The account is created inactive … the role is only a request. The response is the same whether or not the email is already registered (202), and an existing account is never changed. Limited to 5 registrations an hour per address (429)."

**Request budget (the limit is shared by every test and by the owner's manual tests):** 3 real registrations in the curl run and 1 in the UI run = 4 of 5 used in the hour. No attempt was made to provoke a real 429.

**Step 4, backend only (`docs/smoke/register-curl.sh`, no Authorization header):**
| # | Case | Result |
|---|---|---|
| 1 | NEW email `smoke-reg-1793431273@example.com`, role **ADMIN**, strong password | **202** `{"status":true,"message":"Registration received. If this email was not already registered, an administrator must activate the account before it can sign in."}` (this CREATED one inactive user) |
| 2 | EXISTING email (`jordan.rivera@example.com`, the leftover test user) | **202**, body **byte-identical** to case 1 (no way to tell the two apart) |
| 3 | invalid body (bad email, blank name, role BOSS, password `1`) | 400 `[{"email":["Enter a valid email address."],"name":["This field may not be blank."],"role":["\"BOSS\" is not a valid choice. Allowed values: ADMIN, MANAGER, SALES"]}]` (the password rule is not reported: serializer errors short-circuit the view-level password rules, as with create user) |
| 5 | sign-in as the NEW account that asked for ADMIN | **401** (inactive: the requested role grants nothing) |
| 6 | sign-in as the EXISTING account with the password sent in case 2, and with its old password | 401 and 401: **the existing account was not changed** |
Not exercised on purpose: password-strength messages for register (a request that passes would create a user), real 429.

**Step 6, UI (`docs/smoke/register-ui-smoke.cjs`, own dev server on 5174, real backend): 19 of 19 passed.**
- New public screen **`/register`** ("Request access"), reached from a new link on the login card; no API call on load; fields Name, Email, Password, Repeat password; **no role field** (the server default SALES applies and an administrator decides); password fields are `type=password` with `autocomplete=new-password`.
- Client checks send nothing: empty submit, invalid email, password under 8, confirmation mismatch, name over 255.
- Stubbed answers (nothing reached the server): 429 shows "Too many registration requests from this address. Please try again later." (not the generic "in a moment", because the limit is hourly) and keeps the typed values; a 400 puts each message under its own field; unreachable server and 500 show friendly or generic text, the raw error never appears.
- The ONE real request (existing email, double-clicked): exactly one `POST /api/v1/auth/register/`, **no Authorization header**, no query, body keys exactly `email,name,password`, answered 202.
- The success panel says "Request received … You cannot sign in until the account has been activated." It never says an account was created or that the person can sign in; the form disappears, the password is nowhere on the page, and "Back to sign in" returns to `/login`.
- A signed-in user opening `/register` is sent to `/dashboard`. Console: no password or token text.
- Regression after refactoring `LoginPage` into a shared `PublicPage` wrapper: `login-ui` 21/21, `logout-ui` 15/15.

**Design decisions:**
- The UI shows its own fixed neutral text instead of the server's sentence, so it cannot drift into promising anything; the server sentence is consistent with it.
- `role` is not sent. The schema allows a public caller to request ADMIN, which the server neutralizes, but offering it on a public form looked wrong; trivial to add if the owner wants it (the call site is `register()` in `src/api/auth.js`).

**Not verified:**
- A real 429 (spent budget would block the owner's manual tests for up to an hour).
- Real password-strength and `role` messages for register through the UI.
- That an administrator can later activate the account (there is no activation endpoint in the schema yet) and that it then signs in with the chosen password.
- Whether a stale or expired `Authorization` header on this public endpoint would break it (the client never sends one: `skipAuth`).

**Changed:** `src/api/auth.js` (`register`), new `src/components/RegisterForm.jsx`, new `src/page-content/register.html`, `src/pageMarkup.js`, `src/routes.js` (`/register`), `src/App.jsx` (`LoginPage` became the shared `PublicPage`; login and register use it), `src/components/LoginForm.jsx` ("Request access" link), `docs/smoke/register-curl.sh`, `docs/smoke/register-ui-smoke.cjs`.
**Left in the database (owner to delete, no delete endpoint):** `smoke-reg-1793431273@example.com` (inactive), in addition to the two users already listed.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean.
**Proposed commit:** `feat(auth): add request-access screen bound to auth/register/`

## 2026-10-31: POST auth/user/create/ — status: BOUND (with an incident, see below)

**Schema (re-fetched):** `POST /api/v1/auth/user/create/`, bearer required, ADMIN only; body `{email (max 254), name (max 255), role (ADMIN|MANAGER|SALES, default SALES), password (max 128)}`; 201 with the created `User`. The schema now also lists `companies/company/*` and `companies/contact/*` (create, get, get_all, update, delete): the S9 slice has landed. Not bound this turn.

**INCIDENT (my mistake, disclosed):** the first run of `docs/smoke/usercreate-curl.sh` was meant to be "safe" (create nothing) but case 15 paired a valid name and role with the password `jordan.rivera` for `jordan.rivera@example.com`, which I assumed the server would reject as too similar. It was accepted, and a real user was created: **userId 4, `jordan.rivera@example.com`, SALES, active**. I logged in as it once to confirm, replaced its password with a random value saved nowhere (login with the weak one then gave 401), and fixed the script. It still exists and needs deleting. Lessons recorded in the script header: never rely on an assumption about what the server will reject, and note that the role guard I then added short-circuits the view-level password rules (a serializer error such as role=BOSS hides the password-strength messages), so those rules cannot be re-tested safely.

**Step 4, backend only (`docs/smoke/usercreate-curl.sh`, safe mode; second run: zero 2xx):**
| # | Case | Result |
|---|---|---|
| 1 | no token | 401 "Authentication credentials were not provided." |
| 2 | SALES token | **403** `{"message":"Forbidden access","error":["You do not have permission to perform this action."]}` |
| 3 | MANAGER token | **403**, same (ADMIN only, confirmed for both other roles) |
| 4 | garbage bearer | 401 nested `{detail, code, messages}` shape |
| 5 | empty body | 400 `[{"email":[…required],"name":[…required],"password":[…required]}]` (role not required) |
| 6 | email only | 400 name + password required |
| 7 | invalid email | 400 "Enter a valid email address." |
| 8 | blank name | 400 "This field may not be blank." |
| 9 | name of 256 chars | 400 "Ensure this field has no more than 255 characters." |
| 10 / 11 | role `BOSS` / `admin` | 400 `"BOSS" is not a valid choice. Allowed values: ADMIN, MANAGER, SALES` (case-sensitive) |
| 12 | short password | 400 "This password is too short. It must contain at least 8 characters." (observed in the first, unguarded run) |
| 13 | common | 400 "This password is too common." (same run) |
| 14 | all digits | 400 "The password is too similar to the Email." + "This password is entirely numeric." (same run) |
| 15 | password = email local part | **201 Created: accepted** (the incident above); data `{userId 4, email, name, role SALES, isActive true, lastLogin null, createdAt, updatedAt}`, message "User created" |
| 16 | password over 128 | 400 "Ensure this field has no more than 128 characters." |
| 17 | duplicate email (existing MANAGER), otherwise valid | **409** `{"message":"A user with this email already exists","error":["A user with this email already exists"]}` |
Role checks come before validation (403 for MANAGER/SALES is returned with an invalid body). No throttle seen in about 20 calls.

**Step 6, UI (`docs/smoke/usercreate-ui-smoke.cjs`, own dev server on 5174, real backend): 21 of 21 passed** (a first safe run was 17/18 because the test's wait matched the field hint "not too common" before the stubbed response arrived; fixed to wait for the server sentence).
- ADMIN sees a new "Create user" card on Settings (Name, Email, Role, Initial password). Role list `ADMIN:Administrator, MANAGER:Manager, SALES:Sales`, default SALES (the server default). Password field is `type=password`, `autocomplete=new-password`.
- Client checks send nothing: empty submit, invalid email, name over 255 plus password under 8.
- Duplicate email against the real server, double-clicked: ONE `POST /api/v1/auth/user/create/`, 409, "A user with this email already exists" shown under Email; bearer present; body keys exactly `email,name,password,role`; no query; the user stays signed in; the password is not echoed.
- Simulated server answers: a 400 with field errors shows each message under its own field; 403 "Forbidden access" alert; unreachable server and 429 show friendly messages.
- MANAGER and SALES (real logins): Settings has NO "Create user" card, keeps "Change password", and makes no create request.
- **One real creation (authorized by the owner):** role MANAGER via the UI: HTTP 201; the success message shows the name, email and role as returned by the server; the form is cleared and the password is nowhere on the page; the new user signed in at once with role MANAGER and `isActive` true. Its password was then replaced by a random one saved nowhere. Left behind: **`smoke-1793430809941@example.com`** (MANAGER).
- Console: no password or token text. Regression after the shared-code changes: `me-ui` 17/17, `password-ui` 21/21 (MANAGER password restored, temp file gone), `login-ui` 21/21.

**Deviations / findings:**
- A password equal to the email's local part (`jordan.rivera` for `jordan.rivera@example.com`) is accepted: the similarity rule is only a ratio check. Worth telling the backend owner.
- A new account is created ACTIVE and can sign in immediately, unlike `auth/register/` (which stays inactive until an ADMIN activates it).
- Field errors from the serializer (role, email, name) suppress the password-strength messages; both appear only once the serializer part is valid.
- There is no delete or deactivate endpoint in the schema, so test users cannot be removed through the API.

**Not verified:**
- Omitting `role` (server default SALES): the form always sends the role explicitly.
- Creating an ADMIN user, and the password-strength messages through the UI against the real server (only with a stub; the real messages come from the unguarded curl run).
- Whether extra fields (e.g. `is_active`, `is_superuser`) are ignored by the server (mass assignment); would need another real creation.
- A user created as MANAGER/ADMIN actually seeing role-specific menus: only login role labels were checked.
- Throttle on this endpoint.

**Changed:** `src/api/auth.js` (`createUser`), new `src/components/CreateUserCard.jsx`, `src/auth/permissions.js` (`ROLE_OPTIONS`, `canCreateUsers`), `src/page-content/settings.html` (`#createUserRoot`), `src/App.jsx` (second `pagePanels` entry), `docs/smoke/usercreate-curl.sh`, `docs/smoke/usercreate-ui-smoke.cjs`. The test scripts contain one inert test-only constant (`Tr4de-Pilot-Zq81!`): every account created with it has since had its password replaced by a random one.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean for every real dev password seen this session and for JWT-shaped strings.
**Proposed commit:** `feat(auth): add admin-only create-user card bound to auth/user/create/`

## 2026-10-31: PUT auth/user/update_password/ — status: BOUND

**Test account:** MANAGER (least used). The password was really changed and changed back, in both the curl and the UI runs. Each script writes a random temporary password to a private scratchpad file (mode 600) BEFORE the change, restores the original, verifies the original logs in again, and only then deletes the file; the UI script also has a `finally` that restores through the API. Both ended "restored", and the file is gone.

**Schema (re-fetched):** `PUT /api/v1/auth/user/update_password/`, bearer required, body `{current_password, new_password}` (each max 128), 200 `TokenPair` with message "Password changed". "Signs the user out of every other session and returns a fresh token pair for this one. Throttled (429)."

**Step 4, backend only (`docs/smoke/password-curl.sh`, fingerprints only):**
| # | Case | Result |
|---|---|---|
| 1 | no token | 401 "Authentication credentials were not provided." |
| 2 | empty body | 400 `[{"current_password":["This field is required."],"new_password":["This field is required."]}]` |
| 4 | only `new_password` | 400 `[{"current_password":["This field is required."]}]` |
| 6 | wrong current password | **400** `[{"current_password":["Current password is incorrect"]}]` (not 401, so a typo cannot trigger the session-clearing path) |
| 7 | new == current | 400 `[{"new_password":["The new password must be different from the current password"]}]` |
| 8 | too short | 400 `…This password is too short. It must contain at least 8 characters.` |
| 9 | common | 400 `…This password is too common.` |
| 10 | all digits | 400 `…This password is entirely numeric.` |
| 11 | similar to email | 400 `…The password is too similar to the Email.` |
| 12 | longer than 128 | 400 `…Ensure this field has no more than 128 characters.` |
| 13 | happy path ORIGINAL -> TEMP | 200 `{"message":"Password changed","data":{tokenType, accessToken, refreshToken, expiresIn 1800}}`; both tokens differ from the session's previous pair |
| 14 | after the change | new access on `/me` 200; **old access of THIS session 401; access of the OTHER session 401**; old refresh of this session 401; other session's refresh 401; login with old password 401, with new password 200; the response's refresh token works |
| 15 | TEMP -> ORIGINAL | 200; original password logs in again |
Throttle: about 5 authenticated calls per minute per user, 400s included; unauthenticated 401s do not count. Observed in a first run: five wrong-current attempts returned 400 and the sixth 429 with `Retry-After: 60`, body `Too many requests, please try again later`. The script paces calls 13 s apart.
**Script bug found and fixed on the way:** zsh did not split an optional `-H` header in my helper, so the first run sent no bearer and every case returned 401 (nothing was changed: the script printed "NOT changed" and removed its temp file).

**Step 6, UI (`docs/smoke/password-ui-smoke.cjs`, own dev server on 5174, real backend): 21 of 21 passed** (a first run gave 20/21 because the script compared against a stale recorded response, a test bug; fixed, rerun clean).
- New "Change password" card on Settings (`#changePasswordRoot`, `src/components/ChangePasswordCard.jsx`): three password fields with `current-password` / `new-password` autocomplete.
- Client checks send nothing: empty submit, confirmation mismatch, new == current (and min 8, max 128, with the server's wording).
- Wrong current password: real server 400, the message "Current password is incorrect" appears under the current-password field, the user stays signed in on `/settings`, and the typed passwords are not echoed.
- Happy path with a double click: exactly ONE `PUT`, 200, success message, form cleared. Request: bearer present, body keys exactly `current_password,new_password`, no query. Both stored tokens were replaced (refresh `5e12f52b->7c0928af`, access `efd492bc->ad7666eb`); `sessionStorage` holds only `tp_refresh`, `localStorage` is empty; neither password appears in the DOM, URL or any storage.
- The OTHER session's refresh token was revoked (401). The old password no longer logs in; the new one does. This session survives a reload.
- Simulated 429 ("try again in a moment", typed values kept) and unreachable server (friendly message, still signed in).
- Change back through the UI (a second use of the form, with the new access token): the ORIGINAL password logs in again.
- Console: no password or token text.
- Regression after the shared-code changes (`PageView` mounts, `auth.js`): login 21/21, me 17/17, refresh 20/20, logout 15/15.

**Deviations / findings:**
- The backend invalidates ALL old access tokens on a password change, including the caller's own (token-version style), not just the refresh tokens. The prompt only says refresh tokens die. The client stores the returned pair immediately; any call still in flight with the old access token gets a 401 and is retried with the new one by the stale-token logic from the refresh turn (not exercised with a real change, see below).
- Wrong current password is a 400 on the field `current_password`, not a 401/403.
- Strength rules are server-side and need the user (similarity to email); only length is mirrored in the form.

**Not verified:**
- A call that is in flight at the moment of the change (the old-access-token retry after a password change). The logic is covered by the refresh suite with an invalid token, not with a real password change.
- A real 429 through the UI (the 429 was observed with curl; the UI case uses a stubbed response).
- ADMIN and SALES accounts (only MANAGER was used; the endpoint has no role rule).
- Whether the other session's browser notices anything before its next request (it has no push channel; its next call will fail and send it to sign-in).
- Server messages that mention "the Email" use the server's own wording.

**Changed:** `src/api/auth.js` (`changePassword`), new `src/components/ChangePasswordCard.jsx`, `src/page-content/settings.html` (`#changePasswordRoot`), `src/App.jsx` (`pagePanels` + `PageView` mounts React panels into static pages; `createElement`), `docs/smoke/password-curl.sh`, `docs/smoke/password-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan of tracked and untracked files clean (all dev passwords seen this session and JWT-shaped strings).
**Proposed commit:** `feat(auth): add change-password card bound to auth/user/update_password/`

## 2026-10-31: POST auth/logout/ — status: BOUND

**Schema (re-fetched):** `POST /api/v1/auth/logout/`, **bearer required** (`jwtAuth`), body `{refresh}` (max 2000), 200 `{status, message}` with no `data`. "Revoke a refresh token of the signed-in user. The access token stays valid until it expires."

**Step 4, backend only (`docs/smoke/logout-curl.sh`, fingerprints only):**
| # | Case | Result |
|---|---|---|
| 1 | ADMIN bearer + own refresh | 200 `{"status":true,"message":"Logged out"}` |
| 2 | refresh with that token afterwards | 401 `["Invalid or expired refresh token"]` |
| 3 | the access token afterwards | 200 (stateless, as documented) |
| 4 | logout again with the revoked token | 401, same message (NOT idempotent) |
| 5 / 6 | missing / blank `refresh` | 400 `[{"refresh":["This field is required."]}]` / `…may not be blank.` |
| 7 | garbage refresh, valid bearer | 401 `["Invalid or expired refresh token"]` |
| 8 | access token sent as refresh | 401, same |
| 9 | 2001 characters | 400 `…no more than 2000 characters.` |
| 10 | no Authorization header | 401 `["Authentication credentials were not provided."]` |
| 11 | garbage bearer | 401 nested `{detail, code, messages}` shape |
| 12 | ADMIN bearer + SALES refresh | 403 `{"message":"Forbidden access","error":["Forbidden access"]}` |
| 13 | was the SALES token touched by #12? | refresh with it: 200, untouched |
| 14 | ADMIN's own token after the failed attempts | logout 200, untouched |
Takeaways that drove the client: bearer is mandatory; a 401 can mean "access token expired" OR "refresh token already dead" (same status); the old access token keeps working after logout.

**Design (src/auth/signOut.js):** sign-out first tries to revoke on the server, then ALWAYS clears the session. It does not use the interceptor's automatic refresh-and-retry, because that would retry the same body: the refresh would retire the token in the body and leave the freshly issued one alive. Instead, on a 401 it refreshes once and revokes the NEW refresh token. A non-401 failure (network, 5xx) is logged and ignored. A 4 s deadline stops a hanging server from trapping the user. Single flight, so a double click sends one request. Also: `refreshAccessToken` now drops a result that arrives after sign-out (`getRefreshToken() !== refresh`), so a refresh in flight cannot quietly sign the user back in.

**Step 6, UI (`docs/smoke/logout-ui-smoke.cjs`, own dev server on 5174, real backend): 15 of 15 passed.** Server-side revocation is proven by asking the backend directly (from the script, token never printed) whether the token still refreshes.
- Normal sign out from `/followups`, double-clicked: exactly ONE `POST /api/v1/auth/logout/` and nothing else; bearer present; body keys exactly `refresh` and it is the stored token; no query. Lands on `/login`, `sessionStorage` and `localStorage` empty. The token then gives **401** on the server. `/dashboard` is closed again.
- Expired access token: order is `logout(401) -> refresh -> logout(200)`. The second logout revokes the NEW token. Both the original and the rotated tokens are dead on the server (401 each).
- Logout call fails (aborted): signed out locally in 47-56 ms; a warning without token text is logged. A refresh still in flight (its response held 1.5 s after the server processed it) is dropped: no tokens stored, still on `/login`.
- Logout hangs: signed out after the 4 s deadline (4025 ms), not left waiting.
- Same tab: sign out from `/companies`, log in again: lands on `/dashboard`, not `/companies`.
- Console: no token, password or `expired.invalid.token`.
- Regression after the shared-code change: `refresh-ui-smoke` 20/20, `me-ui-smoke` 17/17, `login-ui-smoke` 21/21.

**Deviations found:**
- Logout is not idempotent (second call 401) and the "forbidden" case returns 403 with `message` and `error` both "Forbidden access".
- `refreshAccessToken` could, before this turn, store tokens that arrived after sign-out (a refresh in flight when the user clicked Sign out). Fixed and tested.

**Known limits (not hidden):**
- If the logout call fails (server down, timeout), the refresh token stays valid on the server until it expires; the browser forgets it, so only someone who already copied it could use it. There is no retry queue.
- With a hanging server the user waits up to 4 s after clicking Sign out, with no spinner.
- Not tested: sign out with an inactive account; two tabs (each tab has its own `sessionStorage` session, so signing out in one does not sign out the other).
- The 4 s deadline does not cancel the in-flight request; it completes in the background.

**Changed:** `src/api/auth.js` (`logout`), `src/auth/signOut.js` (new), `src/api/client.js` (drop refresh results that arrive after sign-out), `src/App.jsx` (Sign out link calls `signOut()` then goes to `/login`), `docs/smoke/logout-curl.sh`, `docs/smoke/logout-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan of tracked and untracked files clean.
**Proposed commit:** `feat(auth): bind sign out to auth/logout/ and revoke the refresh token`

## 2026-10-31: POST auth/refresh/ — status: BOUND

**Schema (re-fetched):** `POST /api/v1/auth/refresh/`, public, body `{refresh}` (max 2000 chars), returns `TokenPair {tokenType, accessToken, refreshToken, expiresIn}`; "each refresh token can be used once; the old one is revoked".

**Step 4, backend only (`docs/smoke/refresh-curl.sh`; tokens shown as 8-hex SHA-256 fingerprints only):**
| # | Case | Result |
|---|---|---|
| 1 | refresh R1 (fresh from login) | 200 `"Token refreshed"`, `expiresIn 1800`, `tokenType Bearer`; both tokens changed (access `f3583db5`->`2b68687e`, refresh `1999e97d`->`b2decae8`) |
| 2 | new access token on `auth/me/` | 200 |
| 2b | OLD access token after the refresh | 200 (access tokens are stateless; the old one lives until it expires) |
| 3 | reuse R1 | 401 `["Invalid or expired refresh token"]` |
| 4 | the NEW refresh R2 after R1 was reused | 200: reuse does NOT revoke the newer token (no token-family lockout) |
| 5 | missing field | 400 `[{"refresh":["This field is required."]}]` |
| 6 | blank | 400 `[{"refresh":["This field may not be blank."]}]` |
| 7 | garbage | 401 `["Invalid or expired refresh token"]` |
| 8 | ACCESS token sent as refresh | 401, same message |
| 9 | 2001 characters | 400 `[{"refresh":["Ensure this field has no more than 2000 characters."]}]` |
| 10 | valid refresh while also sending an Authorization header | 200 (header ignored) |
No 403/404/409 cases observed. No throttle seen on this endpoint.

**Client weaknesses found by reviewing the foundation code against those results, fixed this turn:**
1. Any refresh failure (timeout, 500) cleared the session, so a network blip logged the user out. Now only a server rejection of the token (400/401/403, `isTokenRejection`) ends the session; otherwise the session and refresh token are kept and the caller gets the network/500 error.
2. A call still in flight with the old token, whose 401 arrived after another call had already refreshed, started a second refresh and burned the new single-use token. Now the interceptor compares the token the failed request used with the current one and simply retries with the fresh token.
3. A failed restore on page load (server down) discarded the refresh token. Now `suspendSession()` goes to sign-in but keeps it, so a reload retries; only a rejected token clears it.

**Step 6, UI (`docs/smoke/refresh-ui-smoke.cjs`, own dev server on port 5174, real backend): 20 of 20 passed.** "Expired access token" is simulated by swapping in an invalid access token while keeping the real refresh token; to the server that is the same 401.
- Expired token: `me(401) -> refresh -> me(200)`, nothing else. Refresh request is `POST /api/v1/auth/refresh/`, body keys exactly `refresh`, no Authorization header, no query. The retry carries a new bearer. After it, the stored refresh token and the in-memory access token both changed (fingerprints `f1e6691d->afdc4cad`, `a2f141fc->49f19e87`).
- 4 parallel calls with an expired token: all succeed, exactly ONE refresh (8 `me` calls = 4 + 4 retries).
- Late 401 from a call sent with the old token: both calls succeed, still only ONE refresh.
- Refresh unreachable (aborted): call fails with status 0 and the friendly message, session and refresh token kept, user stays on `/dashboard`. Refresh answering 500 (simulated, body with a fake DB error): generic message, session kept, raw text not on the page. The refresh token is untouched, and the next call recovers.
- Reload: exactly `refresh` then `me`, one each. Reload with the server unreachable: lands on `/login`, refresh token kept; reloading once the server is back restores the session.
- A rotated-away (stale) refresh token: call rejects 401 after ONE refresh attempt, no retry loop, user sent to `/login`, `sessionStorage` emptied, `localStorage` never held anything.
- Console: no token or password text.
- Regressions on the changed shared code: `me-ui-smoke` 17/17, `login-ui-smoke` 21/21.

**Not verified:**
- A genuinely expired access token (30 min wait). The invalid-token swap is equivalent for the server, but the exact expiry path was not waited out.
- Behaviour with two tabs open: `sessionStorage` is per tab, so each tab owns its own session and refresh token; not exercised.
- The late-401 case (3) has no control run without the fix, so it demonstrates the fixed behaviour, not that the old code would have failed.
- A refresh while the account has been deactivated server-side (needs an inactive user; will not create one).
- A suspended session (server down at reload) lands on `/login` with no explanatory message; the form is shown as if signed out.

**Changed:** `src/api/client.js` (`isTokenRejection`, stale-token retry, keep-session-on-transient-failure), `src/auth/restore.js`, `src/auth/session.js` (`suspendSession`), `docs/smoke/refresh-curl.sh`, `docs/smoke/refresh-ui-smoke.cjs`; `BASE_URL` env support in the login and me smoke scripts.
**Process note:** a dev server (pid 36221, started by the owner) was already on 5173. It was left running; tests ran on a separate server on 5174 because editing the client under a shared hot-reloading server duplicates modules for dynamic imports.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan of tracked and untracked files clean.
**Proposed commit:** `fix(auth): sign off auth/refresh/ and keep the session through transient failures`

## 2026-10-31: GET auth/me/ — status: BOUND

**Schema (re-fetched):** `GET /api/v1/auth/me/`, bearer required, optional query `values` (comma-separated fields), returns `User` `{userId, email, name, role, isActive, lastLogin, createdAt, updatedAt}`. The UI does not use `values`.

**Step 4, backend only (`docs/smoke/me-curl.sh`, tokens never printed):**
| # | Case | Status | Body |
|---|---|---|---|
| 1 | ADMIN token | 200 | `{"status":true,"message":"User fetched","data":{"userId":1,"email":"admin@tradepilot.local","name":"Admin","role":"ADMIN",…}}` |
| 2 | SALES token | 200 | same shape, `userId 3`, `name "Sales"`, `role "SALES"` |
| 3 | `?values=email,role` | 200 | `data` holds only `email` and `role` |
| 4 | `?values=nonsense` | 400 | `error:["Unsupported column name: nonsense"]` |
| 5 | no token | 401 | `error:["Authentication credentials were not provided."]`, `WWW-Authenticate: Bearer realm="api"` |
| 6 | garbage bearer | 401 | `error:[{"detail":"Given token not valid for any token type","code":"token_not_valid","messages":[{…}]}]` |
| 7 | `Authorization: Token <valid>` | 401 | "credentials were not provided" |
| 8 | refresh token used as bearer | 401 | same nested shape, message "Token has wrong type" |
No 403/404/409 cases exist for this endpoint (no role rule, always the caller's own record).

**Step 6, UI (`docs/smoke/me-ui-smoke.cjs`, Playwright on a fresh `npm run dev`): 17 of 17 passed.**
- ADMIN login: header shows "A / Admin / Administrator" (no more "Aakash Srivastava"); exactly ONE `GET /api/v1/auth/me/` with bearer, no body, no query; chip equals the response; `sessionStorage` holds only `tp_refresh`, `localStorage` empty.
- Navigating to another page does not refetch (still one call).
- Reload: calls go `auth/refresh/` then `auth/me/`, one each, and the chip is filled.
- SALES login (real): chip "S / Sales / Sales".
- Menu: ADMIN and SALES see all 14 links (no per-role rules exist yet, see Decisions in CLAUDE.md).
- Simulated `/me` responses (cannot create such users): role `AUDITOR` -> chip "Unknown role" and the menu shrinks to Overview + Sign out, empty groups hidden; a name of `<img src=x onerror=…>Eve` renders as literal text, no element injected, no script ran; a 500 with a raw DB error -> chip "Profile unavailable", raw text never in the page, the page still renders, menu falls back to least access.
- Real 401 with a garbage bearer: the `ApiError` carries the clean text "Given token not valid for any token type", no `[object Object]`; two concurrent calls caused exactly ONE refresh and then the session was cleared.
- Console: no password or token text.
- Regression: `docs/smoke/login-ui-smoke.cjs` still 21/21 after the shared-code changes.

**Deviations found:**
- A 401 for a bad token puts a nested object in `error` (`{detail, code, messages}`), not a string. Fixed in `splitErrorDetail` (`src/api/client.js`); only strings are kept now.
- The login response and `/me` return the same `User` shape, so the user from login is shown at once and `/me` then confirms it.

**Harness lesson (cost me one false alarm):** a stale dev server from an earlier turn still held port 5173, so a "fresh" `npm run dev` silently failed and the tests hit the old server. Its hot-reloaded modules had `?t=` URLs, so dynamic `import('/src/…')` in a test got a second copy of the session module (request sent without bearer). Always check `ps` and the Vite log before testing; stop servers with `pkill -f "node_modules/.bin/vite"`.

**NOT verified / known gaps:**
- Real accounts with an unrecognised role, or `isActive: false`: simulated or not exercised (will not create users).
- MANAGER through the UI (same path as ADMIN/SALES).
- Role-based menu is cosmetic: typing a URL such as `/companies` still opens the page for an unknown role. The backend must answer 403 for real data; add a route-level block when the first role-restricted endpoint lands.
- Demo text still names "Aakash": the dashboard greeting ("Good morning, Aakash ✦") and owner columns on companies, followups, company-new, followup-new, add-deal, opportunity-new. The sidebar workspace badge still shows "AS" and the sidebar counts (128, 12) are demo. The "Demo data" badge for unbound screens has not been built yet.
- `auth/refresh/` is exercised in passing (reload and bad-token cases) but not signed off; rotation and retry-after-401 with a valid token still need their own turn.

**Changed:** `src/api/auth.js` (`fetchMe`), `src/api/client.js` (error parsing), `src/auth/session.js` (`setCurrentUser`, `userLoaded`), new `src/auth/currentUser.js` (single-flight `loadCurrentUser`), new `src/auth/permissions.js` (role labels, least-access page set), new `src/components/UserChip.jsx`, `src/shell.js` (hard-coded user replaced by `#headerUserRoot`), `src/App.jsx` (chip portal, role-based menu), `docs/smoke/me-curl.sh`, `docs/smoke/me-ui-smoke.cjs`.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan of tracked and untracked files clean.
**Proposed commit:** `feat(auth): bind header user and role-based menu to auth/me/`

## 2026-10-31: POST auth/login/ — status: BOUND (re-run after the database was restored)

Backend restored by the owner; ADMIN curl login returned 200 again (request id `ae16afb7edc84fe19f502d852ec3bfe2`). Re-ran the whole UI script, `docs/smoke/login-ui-smoke.cjs`, with new dev credentials passed through env vars: **21 of 21 assertions passed**, including the four that were blocked on 2026-10-30:
- UI-side check of the 200 envelope: `tokenType, accessToken, refreshToken, expiresIn` present, `user.role = ADMIN`, `expiresIn = 1800`.
- Sign out after a real login: back on `/login`, `sessionStorage` empty.
- Console after a real login and all failure cases: no password, no token (lines show only status, message, requestId, method, url).
- SALES login through the UI: 200, `role = SALES`, lands on `/dashboard` (no `from`).

**Fix made during this run:** opening `/login` after a reload while a refresh token survived showed the login form again, because only the route guard restored sessions. `LoginPage` now restores too (shows "Restoring your session…", then goes to `from` or `/dashboard`). Verified as check 12 in the script. This incidentally exercised a successful `auth/refresh/` exchange, but that endpoint is not signed off: rotation, retry of a 401'd request and the old-token-dies case still need their own turn.

**Still not covered:** MANAGER login through the UI (same code path as ADMIN/SALES); inactive-account login (needs an inactive user); the 429 and 500 screens use simulated responses (the real 429 and a real 500 were observed with curl and the real 500 also rendered correctly on 2026-10-30); `Retry-After` is not shown.
**Checks:** `npm run lint` exit 0, `npm run build` exit 0, secret scan clean (no credentials or token strings in `src/`, `docs/`, `dist/`, `CLAUDE.md`).
**Proposed commit:** `feat(auth): bind login form to auth/login/ and remove demo credentials`

## 2026-10-30: POST auth/login/ — history: was BLOCKED by the backend on 2026-10-30

**Why not BOUND:** midway through the UI smoke test the backend started returning 500 for every login (`no such table: users`), so four UI checks could not be completed. Everything that did run passed. Re-run `docs/smoke/login-ui-smoke.cjs` once the backend database is restored (command at the end of this section).

**Schema (re-fetched):** `POST /api/v1/auth/login/`, body `{email (max 254), password (max 128)}`, both required; responses documented 200/400/401/403/404/409, throttling (429) described in the endpoint text.

**Step 4, backend only (curl, tokens redacted; all run BEFORE the database problem):**
| # | Case | Status | Body |
|---|---|---|---|
| 1 | happy path ADMIN | 200 | `{"status":true,"message":"Login successful","data":{"tokenType":"Bearer","accessToken":"eyJhbGci…","refreshToken":"eyJhbGci…","expiresIn":1800,"user":{"userId":1,"email":"admin@tradepilot.local","name":"Dev Admin","role":"ADMIN","isActive":true,"lastLogin":…,"createdAt":…,"updatedAt":…}}}` |
| 2 | missing password | 400 | `{"status":false,"message":"Validation Error","error":[{"password":["This field is required."]}]}` |
| 3 | bad email + blank password | 400 | `error:[{"email":["Enter a valid email address."],"password":["This field may not be blank."]}]` |
| 4 | empty body | 400 | `error:[{"email":["This field is required."],"password":["This field is required."]}]` |
| 5 | wrong password, known email | 401 | `{"status":false,"message":"Authentication Error","error":["Invalid credentials"]}` |
| 6 | unknown email | 401 | identical body to #5 (same message, as required) |
| 7 | throttle probe (throwaway email, 5th attempt in the minute) | 429 | `Retry-After: 51`, `{"status":false,"message":"Too many requests, please try again later","error":["Request was throttled. Expected available in 51 seconds."]}` |
No-token and 403/404/409 cases do not apply to this public endpoint.

**Step 6, UI (Playwright against `npm run dev`, real backend). Run 1 (backend healthy): 17 of 18 assertions passed, then the script crashed on a race of its own** (it read the response log before the body finished loading; the login itself had worked — the page was on `/followups`). Verified in that run:
- anonymous `/followups` goes to `/login`; no prefilled email/password, no "Demo:" hint, no `admin123` anywhere in the page
- empty submit and malformed email are blocked client-side with the server's wording, zero requests
- wrong password: exactly one POST, 401, fixed screen text "Invalid email or password.", stays on `/login`, no server wording or hint at the cause
- simulated failures: request aborted -> "Cannot reach the server…"; simulated 429 -> "Too many attempts. Try again in a moment."; simulated 500 with a raw-text body -> generic text only (the raw text never appears)
- real 400 against the server: `ApiError.fieldErrors = {password: ["This field may not be blank."]}` (after the parsing fix below)
- loading state: button disabled and reads "Signing in…"; a double click sent exactly ONE request
- request: `POST /api/v1/auth/login/`, JSON keys exactly `email,password`, no `Authorization` header, no query string
- success: redirected to the page originally requested (`/followups`); `localStorage` has no keys; `sessionStorage` has only `tp_refresh`
Run 2 (after the 65 s throttle wait): the backend was already failing (below). Wrong-password attempt rendered the generic 500 text, which also confirms in real conditions that the UI does not show the server's raw error.

**NOT verified (blocked by the backend problem):**
1. The UI-side check of the 200 response body (the curl case 1 above covers the contract).
2. Sign out after a real login (the foundation test covered sign out with fake tokens).
3. Console cleanliness after a real login (the foundation run and run 1 console were clean for failures).
4. SALES (and MANAGER) login through the UI.
Also not covered: server-side `403`, `404`, `409` for login (none expected), inactive-account login (needs an inactive user, which I will not create).

**Backend bug report (for the backend owner):**
- Since roughly 10:10 UTC on 2026-10-30, `POST /api/v1/auth/login/` returns `500 {"status":false,"message":"Server Error","error":["no such table: users"]}` for every input (valid creds, wrong password, unknown email). Example request ids: `210c45f6e026455c9851acd5b4152fdc`, `f1cc07d8c8364fa8bb9f0e04c83f87fc`, `305e67f8a2f04a249c6ebb4615dafcf8`. `/api/schema/` still answers 200. It worked minutes earlier (request `84c2c239a4414169b1c50a0d3002a983` returned 200 for admin). Likely cause: the SQLite file behind `runserver` (started 05:47) was replaced or migrations were reset while the server kept running; re-run migrations and recreate the three dev users.
- Contract breach: the 500 body puts the raw exception text in `error` (`"no such table: users"`). The contract says 500 must be generic. The frontend never displays it (verified), but it leaks internals to any client.

**Deviations found (prompt vs backend):**
- A 400's `error` is a list that contains one field map (`[{"password":["…"]}]`), not a list of strings. My foundation `toApiError` printed "[object Object]" for it; fixed in `src/api/client.js` (`splitErrorDetail`) and verified (run 1 case 8).
- 401 `message` is the fixed "Authentication Error"; the detail is `error[0]` = "Invalid credentials". The login screen shows its own fixed text instead.
- The 429 response includes a `Retry-After` header. Not used yet; the UI says "Try again in a moment".
- The per-address limit counts every login POST (including 400s), so the 429 arrived on the 5th call, not the 11th.

**Changed:** `src/api/auth.js` (new), `src/components/ApiErrorAlert.jsx` (new), `src/components/LoginForm.jsx` (new), `src/api/client.js` (400 parsing), `src/page-content/login.html` (form replaced by `#loginFormRoot`, prefilled credentials and Demo hint removed), `src/App.jsx` (`LoginPage` mounts the form through a portal, redirects to the originally requested path including its query string), `eslint.config.js` (ignore `docs`), `docs/smoke/*` (re-runnable scripts, no credentials inside).
**Checks:** `npm run lint` exit 0, `npm run build` exit 0. Secret scan: no real credentials in `src/`, `docs/`, `dist/`, or the bundle; only the `Bearer ${token}` header builder.

**To finish (once the backend is healthy), from the project root with the dev server running:**
`START_DELAY_MS=65000 TP_ADMIN_EMAIL=… TP_ADMIN_PASSWORD=… TP_SALES_EMAIL=… TP_SALES_PASSWORD=… node docs/smoke/login-ui-smoke.cjs`

**Proposed commit:** `feat(auth): bind login form to auth/login/ and remove demo credentials`

## 2026-10-30: Foundation (no endpoint bound)

**Scope:** `src/api/client.js`, session storage, Vite proxy, `.env.example`, `.gitignore`, route guard, real local sign-out. No endpoint is BOUND by this step; `auth/refresh/` is exercised only on its failure path (see "Not verified").

**Decisions (agreed with owner):** access token in memory only, refresh token in `sessionStorage`, nothing in `localStorage`. Dev proxy `/api` to `http://127.0.0.1:8000`, browser base URL `/api/v1`.

**Schema check:** `/api/schema/` (HTTP 200) lists exactly 7 paths, all `auth/*`: login, logout, me, refresh, register, user/create, user/update_password. No companies, notes or actions paths, so those stay NEXT. Login and refresh responses match the prompt: `{status, message, data}` with `data` = `tokenType, accessToken, refreshToken, expiresIn` (+ `user` for login).

**Backend via proxy (curl, no credentials):**
| Case | Result |
|---|---|
| `GET /api/v1/auth/me/` no token | 401 `{"status":false,"message":"Authentication Error","error":["Authentication credentials were not provided."]}`, `X-Request-ID` present |
| `POST /api/v1/auth/refresh/` `{"refresh":"not-a-token"}` | 401 `{"status":false,"message":"Authentication Error","error":["Invalid or expired refresh token"]}`, `X-Request-ID` present |

**Browser run (Playwright against `npm run dev`, 18/18 checks passed):**
- Anonymous `/dashboard` redirects to `/login`; zero API calls; no auth keys in `localStorage`.
- Login submit no longer fakes a session: shows "not connected" notice, no API call, no `tp_auth`.
- Bogus refresh token in `sessionStorage` then reload: exactly one `POST auth/refresh/` with no bearer header, 401, session cleared, lands on `/login`.
- Anonymous `api.get('auth/me/')`: rejects `ApiError` status 401 with `requestId` and the server's `error` list; no refresh attempt (no refresh token).
- Authenticated (fake tokens) shell renders; `tp_refresh` only in `sessionStorage`; `localStorage` empty of tokens. Sign out returns to `/login` and clears `sessionStorage`.
- Two concurrent 401s with an invalid session: exactly ONE refresh call (single flight), no retry loop, session cleared, redirected to `/login`.
- Console output contained no token strings; failure lines show only status, message, requestId, method, url.

**Checks:** `npm run lint` exit 0, `npm run build` exit 0 (baseline lint had 14 errors, all in legacy `reference-html/`, now excluded in `eslint.config.js`). Secret scan of changed files: only the `Bearer ${token}` header builder and comments; no credentials in `src/` or `dist/`.

**Not verified:**
- Refresh SUCCESS path (token rotation, retry of the original request with the new token, `setTokens` replacing the stored pair). Needs a real login; verified in the `auth/refresh/` turn.
- Silent restore after reload with a valid refresh token (same reason).
- Any 403, 409, 429 handling in `toApiError` (code paths exist, not exercised).
- The real shape of 400 `error` for field-level validation (array vs object); `ApiError` accepts both. Confirm in the login turn.
- Server-side revocation on sign-out: sign-out is local only until `auth/logout/` is bound, so the refresh token stays valid on the server until it expires.

**Deviations (prompt vs schema):**
- `User` object uses `userId`, not `id` (also has `isActive`, `lastLogin`, `createdAt`, `updatedAt`).
- 4xx error bodies use `message: "Authentication Error"` for 401s (not the per-case text); field to display is the `error` list.

**Behaviour change to be aware of:** every route except `/login` now requires a session, and sign-in is not wired yet, so the app cannot be entered until `auth/login/` is bound (next step).

**Proposed commit:** `feat(auth): add API client, session store, route guard and dev proxy`

## 2026-12-07 step 1 of the new-backend plan: contact delete refusal, company restore (Undo), research list filters (sample database only)
- Backend (curl on :8001, manager and sales): contact delete with an OPEN follow-up = 409 "This contact has open or in-progress follow-ups. Finish, cancel or reassign them first"; with only a DRAFT = 200; company delete = 200 with `data` {hiddenContacts, hiddenDoNotContact, hiddenFollowUps}; `company/restore` by MANAGER = 200 and brings contacts and follow-ups back, by SALES = 403, on a company that is not deleted = 409 "This company is not deleted"; research list `search_key`, `from_date`, `to_date` (DD-MM-YY; ISO = 400) accepted (0 runs on the sample data).
- UI: `docs/smoke/step1-ui-smoke.cjs` 16/16 on :5175 -> :8001. Throwaways created and deleted by the suite; the main database (:8000) was not touched.
- Not verified: matching rows for the run filters (no runs in the sample data); ADMIN; merged-company restore (409).

## 2026-12-07 step 2: people pickers from auth/user/get_all, creator and requester names (sample database only)
- Backend (curl on :8001): every role gets {userId, name, role} of ACTIVE people sorted by name; ADMIN also email, isActive, lastLogin, dates; `search_key`, `role` (bad value 400), `limit` 1 to 100, past-the-end page 400; `filter_key=isActive` is 400 for a non-admin; no token = 401; contacts carry `createdByName`.
- UI: `docs/smoke/step2-ui-smoke.cjs` 11/11 on :5175 -> :8001 (owner on Add and Edit company, assignee on Start follow-up, Edit follow-up and Change status, "Added by" on the contact page, fallback when the list request is blocked).
- Not verified: "Requested by" (no research runs in the sample data); ADMIN as the signed-in user; the main database.

## 2026-12-07 step 3: Settings > Users for ADMIN (sample database only)
- Backend (curl on :8001): ADMIN list adds email/isActive/lastLogin; `filter_key=isActive` works for ADMIN; update by MANAGER or SALES on someone else = 403 (readable), own name allowed; only `target_user_id` = 400 "Provide at least one field"; bad role 400; own role or own deactivation 409; unknown id 404; `user_id` instead of `target_user_id` 400; query-only parameters no longer apply; role change and deactivation work and the answer has `ownedCompanies`, `openFollowUps`; reset password: MANAGER 403, weak 400 on `new_password`, own account 409, success signs the person out; the new password works and the old does not.
- UI: `docs/smoke/step3-ui-smoke.cjs` 20/20 (list, own row locked, only changed fields sent, deactivate note and counts, filters, reactivate, weak and good reset, Manager sees nothing).
- Not verified: the main database; the header after an admin renames themselves; many pages of users.

## 2026-12-07 step 4: the Opportunity pipeline board (sample database only)
- Backend (curl on :8001, sales): summary and list answer for every signed-in role; `stage` accepts only the exact names or NONE/UNRECOGNISED (400 otherwise, message lists them); `owner_id` non-integer 400; `filter_key` 400 with a message naming the right parameters; `sort_by` unknown 400 in this build (the notes said unknown values sort last); limit 101 400; past-the-end page 400; no token 401; summary accepts owner_id, country_code, search_key.
- UI: `docs/smoke/step4-ui-smoke.cjs` 16/16 (column order, counts equal the summary, same companies and order as the server, card fields, Unknown for a missing chance, totals, Show more, card link, owner and search filters, column and summary errors with retry, no writes, no Demo badge).
- Not verified: UNRECOGNISED column, ADMIN, the main database.

## 2026-12-07 step 5: Prospects list, stage dropdown and the stricter profile saves (sample database only)
- Backend (curl on :8001, manager): stage accepts the seven names in any capitalisation (stored as listed), anything else 400 with the allowed list, a number 400 "must be text"; probability 101 and -1 400, 0 and 12.5 accepted; value and first order value: negative, 3 decimals and 1,000,000,000,000 400, 999999999999.99 and 0 accepted; the pipeline row then shows the stage, value, probability and weighted value.
- UI: `docs/smoke/step5-ui-smoke.cjs` 20/20 (dropdown, save, no pointless save, refused values never sent, Prospects list equals the server, search, stage filters, sorting, Add prospect, sidebar badge).
- Not verified: ADMIN, the main database, an unrecognised old stage in the dropdown (cannot be created any more).

## 2026-12-07 step 6: Tanshu Setup (sample database only)
- Backend (curl on :8001): profile read by sales, written by manager (sales 403); blank website and name clear to null; overview null 400; lists capped at 50 items of 255, blanks and repeats dropped; website must be a URL; capability create/update/delete as above; `differentiators` is text (the notes say list); price without currency 400; low above high 400; delete only via the address.
- UI: `docs/smoke/step6-ui-smoke.cjs` 21/21 (profile form, changed fields only, list cleaning, clears, capability add/edit/delete with the id in the address, search, read-only Sales view, failed read).
- Not verified: ADMIN, the main database, product recommendations after a research run.


## 2026-12-07: step 7, scoring queue and current score (`scoring/queue/get_all/`, `scoring/queue/summary/get/`) - status: BUILT, sample database only

- curl (sample DB, as Sales): summary 14 / 10 scored / 4 pending / 79.6; filters `state`, `category`, `country_code`, `owner_id`, `search_key`, sorts `currentScore` and `scoredAt`; `state=bad`, `sort_by=bogus` (400, not "last"), `filter_key`, `page_num=99`, `limit=101`, `owner_id=x`, `country_code=USA` all 400; no token 401. Newest score is not the current one: a manual score followed by a system score gave score list newest = system (no overall), brief and queue = manual.
- UI `docs/smoke/step7-ui-smoke.cjs`: 25/25 (figures, order, filters, sorting, CSV of every page, formula cells, failed export, failed summary, company score card for a manual-then-system company, a never-scored company, a pending system score, Sales). Throwaway companies deleted; the sample queue is back to 14 / 10 / 4.
- Not verified: ADMIN, the main database, a large queue.


## 2026-12-07: step 8, enter a score by hand (`scoring/score/create_manual/`) - status: BUILT, sample database only

- curl (sample DB, throwaway company): rules as in CLAUDE.md (value, rationale, product, pitch limits; repeat and unknown dimensions; too few dimensions; 403 for Sales on a company not theirs; 404; 401; query-only 400). Three accidental permanent scores on the throwaway company (hidden with it).
- UI `docs/smoke/step8-ui-smoke.cjs`: 28/28 (form rules send nothing, server refusal shown, one request on a double click, body checked, server record equals what was typed, locked after saving, company card, queue link, 500 and 409 handling, Sales allowed and refused). Two permanent manual scores saved on throwaway companies, which were deleted; the sample queue is back to 14 / 10 / 4.
- Not verified: ADMIN, the main database, a real company.


## 2026-12-07: step 9, import buyer data (`intake/import/*`) - status: BUILT, sample database only

- curl (sample DB): every refusal listed in CLAUDE.md (file type, encoding, rows, size, columns, mapping rules, row filters, ownership, run once). One run done by accident while probing bad input (a READY row number in `include_duplicate_rows` is accepted): it created two companies, deleted afterwards.
- UI `docs/smoke/step9-ui-smoke.cjs`: 38/38 (file checks, server refusal, one upload on a double click, suggestion and mapping rules, resume after reload at steps 2, 3 and 4, counts equal the server, reasons per row, ticking duplicates, confirmation, one run on a double click with the exact body, result equals the server, three companies created and none for skipped rows, mapped values on the new company, cancel, a faulted run and "Check", invalid and unknown ids, Sales refused on a manager's upload, pending in the scoring queue). The three imported companies were deleted.
- Not verified: ADMIN, the main database, an .xlsx file, a file near the limits, a run cut off half way.

## 2026-12-07: step 10, entity resolution and merge - status: BUILT, sample database only

- curl (sample DB, seeded straight into the throwaway database): list filters and sorts, candidates with match reasons, confirm/reject effects and 409s, Sales owner vs non-owner, lookup refusals, aliases, relationships (OUTGOING/INCOMING, unlisted counterparty), merge preview numbers, merge result, no undo, restore refused for merged.
- UI `docs/smoke/step10-ui-smoke.cjs`: 43/43. Stand-ins (labelled): GLEIF 503 and empty answer, merge blocker.
- Not verified: ADMIN, the main database, a real GLEIF lookup, a real merge blocker.

## 2026-12-07: step 11, dashboard figures and opportunity form - status: BUILT, sample database only

- curl (sample DB): `companies/dashboard/get/` as admin, manager and sales (same answer), `top` bounds, unauthenticated 401, POST 405; priority order checked.
- UI `docs/smoke/step11-ui-smoke.cjs`: 27/27 (tiles, stages, priority and recent lists equal the server's; redirects; the form saves four fields once each, partial failure and retry, roles). Stand-ins (labelled): no HIGH level, change figure, null values, dashboard 500, a failed second save.
- Not verified: ADMIN, the main database.


## 2026-12-07 K2.1: Contacts list, company country and owner, several filters at once (sample database only)
- Curl (sales, manager): new fields `companyCountryCode`, `companyOwnerName` (null when the company has none); `seniority`, `department`, `buying_role`, `influence_level`, `preferred_channel`, `data_origin`, `do_not_contact`, `created_by_id` combine with each other, `company_id` and `search_key`; blank ignored; bad values 400 with the allowed list; `sort_by=companyCountryCode` and `filter_key=companyOwnerName` 400. Three throwaway contacts proved the combinations (counts 2, 1, 1, 1, 0, 4, 1, 0).
- UI: `docs/smoke/k21-ui-smoke.cjs` 21/21 as Sales (throwaway company + contacts, deleted at the end; sample DB back to 14 companies). Two test slips fixed on the way (the "Manager" lookup hit another manager account; a second tab has no session).
- Not verified: ADMIN, the main database, a real "Apollo" or "Public web" source.

## 2026-12-07 K2.2: Companies list, contact count, current score, "Created by" filter and sort (sample database only)
- Curl (sales, manager): `contactCount` matched the contacts list and `currentScore` the scoring queue for all 14 companies; `created_by_id` 400 for `abc` and `0`, empty ignored, 999 gives none; `sort_by=createdById` works both ways; sort/`filter_key` on `contactCount` or `currentScore` 400; `company/get` has neither field.
- UI: `docs/smoke/k22-ui-smoke.cjs` 16/16 as Sales, read-only. Screenshot at 1280px: the table scrolls sideways.
- Not verified: ADMIN, the main database.

## 2026-12-07 K2.3: Follow-ups list, wider search and due-date order (sample database only)
- Curl: `search_key` matches title, subject, message (any case), contact name and company name; `action/count` gives the same totals; `sort_by=dueAt` leaves undated last both ways. One throwaway company and follow-up, deleted afterwards.
- Change: the search placeholder and two code comments. No request or sorting code needed.
- UI: `docs/smoke/k23-ui-smoke.cjs` 13/13 as Manager (throwaway records, company deleted at the end). Lint and build pass.
- Not verified: ADMIN, the main database. `followups-list-ui-smoke.cjs` not rerun.

## 2026-12-07 K2.4: contact history, "updated" mark and reply count (sample database only)
- Curl: notes have `updatedAt` and `replyCount` (null for follow-ups); a new item's `updatedAt` is already a few microseconds after `occurredAt`; an edit moves it; a reply or its deletion changes only `replyCount`; a company merge moves `updatedAt` on a note nobody edited. Throwaway companies, deleted (the merged-away one cannot be).
- UI: `docs/smoke/k24-ui-smoke.cjs` 10/10 (Manager signed in, Sales writes the replies; throwaway company deleted at the end). Lint and build pass.
- Not verified: ADMIN, the main database. `timeline-ui` and `note-*-ui` suites not rerun.
- For the backend developer: `docs/frontend-changes-k2.md` should not say "later than"; and merge marks moved notes as updated.

## 2026-12-07 K2.5: notes brought up to date; older suites that expect old behaviour
Found by READING the scripts against today's screens. None of them was run or changed, so there may be more.

| Suite (`docs/smoke/`) | What it still expects | Changed by |
|---|---|---|
| `contacts-list-ui-smoke.cjs`, `contacts-list-real-smoke.cjs` | one "Filter by" box sending `filter_key` | K2.1 |
| `companies-list-real-smoke.cjs` | six table columns | creator column, K2.2 |
| `company-creator-ui-smoke.cjs` | eight columns, "Created by" not sortable | K2.2 |
| `contact-delete-ui-smoke.cjs`, `contact-delete-curl.sh` | a contact with an open follow-up can be deleted | step 1 |
| `company-delete-ui-smoke.cjs` | "cannot be brought back" | step 1 (restore) |
| `research-list-ui-smoke.cjs` | no search or date boxes | step 1 |
| `company-create-ui-smoke.cjs`, `company-edit-ui-smoke.cjs` | read-only owner box, "Assign to me" only | step 2 |
| `followup-create-ui-smoke.cjs`, `followup-status-ui-smoke.cjs` | read-only or two-choice assignee | step 2 |
| `followups-badge-ui-smoke.cjs` | Prospects badge "128" | step 5 |
| `profile-edit-ui-smoke.cjs` | stage typed as free text ("Sample sent") | step 5 |
| `company-score-ui-smoke.cjs` | card reads `score/get_all`, shows the number of scores | step 7 |
| `dashboard-ui-smoke.cjs` | seven sample panels | step 11 |

- No old expectation found by reading (not run): `companies-list-ui`, `followups-list-ui`, `followup-edit-ui`, `profile-clear-ui`, `company-detail-ui`, `score-real-ui`, `timeline-ui`, `note-*-ui`. Earlier notes named some of these as stale; treat both claims as unverified until run. `score-real-ui` compares with the LATEST score, which differs from the current one once a manual score exists.
- Curl scripts mostly print and do not assert; where they "observe" old behaviour (probability 101, research search ignored) the output now differs.
- Most older suites also depend on records in the main database (companies 14, 26, 27, #50), so they will not run on the sample database as they are.
- Found in the app, not changed: `src/page-content/evidence-review.html` still says "Opportunity scoring (still sample data)".
- **Fixed 2026-12-08:** the link now reads "Opportunity scoring", and check 19 of `evidence-review-ui-smoke.cjs` expects the live screen (removed from the table above). Checked on the sample database with a throwaway browser script: link text, it opens `/opportunity-scoring`, no "Demo data" badge, the queue table is there. The full suite was not run (it needs main-database records). Lint and build pass.

### 2026-12-09: older suites run against the main database (read-only ones only)

Eleven read-only suites were run as MANAGER and SALES against port 8000 (web server on 5176, own login limit respected). Result:

| Suite | Before | Action | After |
|---|---|---|---|
| `companies-list-ui`, `followups-list-ui`, `evidence-review-ui` (incl. the fixed check 19), `company-detail-ui`, `score-real-ui` | 21/21, 44/44, 34/34, 20/20, 13/13 | none needed | still pass |
| `company-creator-ui` | 26/33 | table now has ten columns (creator is column 8 and sortable) | 33/33 |
| `research-list-ui` | 29/32 | search + two date boxes exist; empty text is "No runs match these filters."; the requested time cell has a "by <name>" line | 32/32 |
| `followups-badge-ui` | 23/24 | the "128" Prospects badge is gone | 24/24 |
| `contacts-list-ui` | stopped (the "Filter by" box is gone) | marked SUPERSEDED by `k21-ui-smoke.cjs` | n/a |
| `company-score-ui` | 28/34, stopped | marked SUPERSEDED by `step7`/`step8-ui-smoke.cjs` | n/a |
| `dashboard-ui` | 25/31 | marked SUPERSEDED by `step11-ui-smoke.cjs` | n/a |

**Still not run, still expecting old behaviour** (they write data, so they only make sense on the sample database): `contacts-list-real`, `companies-list-real`, `contact-delete-ui` and `-curl`, `company-delete-ui`, `company-create-ui`, `company-edit-ui`, `followup-create-ui`, `followup-status-ui`, `profile-edit-ui`. The behaviour they check is covered by the step 1 to 11 and K2 suites on the sample database.

## 2026-12-09: closed-by on follow-ups (`docs/frontend-changes-closed-by.md`; sample database only; curl first, then the screens)

**Backend, curl (`closedby-curl.py` in the scratchpad, 12/12 on the sample database):** `closedById`/`closedByName` are on `action/get`, `action/get_all` (also selectable with `values=`) and on timeline action items. They name the person who made the change: a manager finishing a Sales person's follow-up names the MANAGER (creator and assignee stay Sales); a cancel by Sales names Sales; an activity created already done names the person who logged it; reopening clears both; sending `closed_by_id` in an update changes nothing. Old closed follow-ups are null (main database: all of them, seen on five DONE rows). The note says reopen needs a reason: the field is `outcome_note`. The sample backend had to be restarted to load the new code and column (`sample.sh` migrates, keeps the data and the logins). The main backend (8000) already has the column.

**Screens:** `format/action.js` (`closedByLabel`, `closedVerb`); follow-up detail shows "Finished by" / "Cancelled by" in the Schedule card (nothing while open, draft or in progress; "Unknown" when the server has no name; "User #n" if only the id); the contact history adds "finished by <name>" / "cancelled by <name>" to an action line, after "added by <creator>". The page updates at once after a status change (the answer carries the fields). No list column was added.

**UI test (`docs/smoke/closedby-ui-smoke.cjs`, 10/10):** finished by manager, cancelled by Sales, open shows nothing, an older follow-up reads "Unknown", closing on screen shows the name without a reload, reopening removes it, the history lines, a logged activity. Lint and build pass. Not verified: ADMIN, the main database in the browser, a hostile name (the same text rendering as the other names).

## 2026-12-09: L1 regression check (`docs/frontend-changes-l1.md`; read-only on the main database)

- **Profile without the engagement facts:** `profile/get` answers 157 fields in 14 modules on both backends (main #50, sample #16); the 20 `internal.*` engagement keys are gone and the 11 sales fields stay. The app never listed or counted them (the earlier "derived fields are shown as empty" wording only existed in notes). Main database, as MANAGER and SALES, nothing written: `company-profile-ui` 39/39, `company-sections-ui` with `READ_ONLY=yes` 32/32, `company-brief-ui` 38/38 (the brief suite signs in as ADMIN too), plus the 45-screen browse earlier today.
- **Key contacts:** ranked by buying role, then seniority, then influence, then name; seen on #14 (economic buyer, final approvers, procurement buyers VP before Director) and #26. Do-not-contact people are left out (#27 lists 1 of 5).
- **Score text:** applies to new scores only; existing scores still carry raw keys (the card prints the server's text as it is). Nothing to change in the app.
- **Not run:** `engagement-ui-smoke.cjs` (hard-coded to port 8000 and it creates companies). No app behaviour changed; one comment updated.

## 2026-12-09: the header search box (`GET companies/search/get/`; backend note `docs/frontend-changes-search.md`)

**Backend (curl, `search-curl.py` in the scratchpad, 29/29 on the sample database and 29/29 on the main database, GET only):** both groups always present with `totalCount` and `items`; default 5 rows a group, `limit` 1 to 10 (0 and 11 are 400); term under 2 characters after trimming, empty, missing, or 101 characters is 400; nothing found is 200 with empty groups; no token 401; Sales reads the same; letter case ignored; `%%`, `__`, quotes, markup, accented and Chinese text are safe (200, nothing matched); a contact is found by the start of its email and by job title; a Do-not-contact contact is found; company totals equal the Companies list for the same term.

**Screen:** the header box asks from 2 characters, after 300 ms, one request per pause (typing a whole word sent one); up to five companies (name, domain, country) and five contacts (name, job title, company, email); "See all N companies/contacts" opens the list with the term already in its box (`/companies?search=`, `/contacts?search=`; the lists read it on arrival and again when reached anew); stale answers are dropped (aborted request plus a term check); server error = fixed message and "Try again"; closes on Escape (focus returns to the box without reopening it), outside click and any page change; Ctrl/Cmd+K focuses it; arrow keys move through results; names are text only.

**UI test (`docs/smoke/search-ui-smoke.cjs`, sample database, 24/24)**: after one genuine flaw fixed (Escape closed the results and then the refocus reopened them). Main database, read-only, as ADMIN and SALES (writes blocked): "smoke" shows 5 of 13 companies and a contact, "See all 13 companies" opens the list with the term in its box, "tanshu" finds TanshuVaidik.

Not verified: alias matches in the browser, ADMIN in the sample suite, phone width (box hidden under 768px, unchanged).

## 2026-12-09: the source list (`GET research/source/get_all/`; backend note `docs/frontend-changes-sources.md`; read-only)

**Backend (curl, `source-curl.py` in the scratchpad, 22/22 on the sample database and on the main database, GET only):** `limit=100` returns all 11 rows (the default page holds 10, so the screen must always send it); every documented field is present; only the four states appear (main: four AVAILABLE and seven NO_ADAPTER; sample: one AVAILABLE, three DISABLED, seven NO_ADAPTER); no key or secret in the answer; filter `state` (a bad value is 400), `search_key` (name and description), `sort_by=name` with `sort_order` (any other `sort_by` is 400), `filter_key` is 400, a page past the end and `limit=101` are 400, POST is 405, no token is 401, a Sales user reads the same list. The default order is the server's own, not alphabetical (adapter sources first).

**Screens:** `/sources` shows one card per source (state, description, then only the facts the server filled in: switch, access checked and date, rate limit, calls in the last 30 days, last call, a terms link if it is http(s), licence notes as text), a count line ("11 sources, 4 ready"), search, state filter and order, Refresh, "Try again" on an error. The old "+ Connect source" button and the six sample cards are gone, and a note says sources are switched on or off in the admin site and that Apollo's people search needs a paid plan (both from the backend note). `/source-enrichment` shows the same cards in two groups ("A research run can use these" and "Not built yet"), with no filters; the sample "Include in run" ticks and "Save source plan" are gone because nothing could save them, and a note says choosing sources is not available yet (it comes with saved research criteria). Both screens are in `BOUND_PAGES`.

**UI test (`docs/smoke/sources-ui-smoke.cjs`, 26/26 on the sample database and 26/26 on the main database, read-only: only reads reach the server):** one request with `limit=100`; the names, order and states equal the server's; website reader "None: always on"; no invented zeros for sources without an adapter; filters and search send one request each; nothing found + "Clear filters"; sort order; 390px width; labelled stand-ins for a NEEDS_SETUP source, a terms link, a `javascript:` link, an unknown state, hostile text, a server error with retry; Source Enrichment as a Sales user. Not verified: ADMIN, a real NEEDS_SETUP source, a real terms link.

## 2026-12-09: L2 identity on the company page (`GET companies/company/identity/get/`): read-only, sample database and main database (GET only)

**Backend (curl, scratchpad `l2-curl.py`, 33 checks on the sample database; seeded with `docs/smoke/step10-seed.py` plus one registry subsidiary made in the database; and a GET-only survey of all companies on the main database as Admin, Manager and Sales):** every documented key is present; any signed-in role gets the same answer; an unknown or deleted company is 404 (a huge id too), `company_id` of 0, -1, text, empty, 1.5 or missing is 400, no token 401, POST 405. Before a registry entity is confirmed: `legalEntity` null, `parents` and `subsidiaries` empty, `candidateCount` counts the unconfirmed ones. After confirming (confidence 95 and a resolved time are set): `legalEntity` filled, parents and subsidiaries listed (both carry `relationshipType` DIRECT_PARENT), the confirmed one no longer counted. Only parent, subsidiary, brand and duplicate links are listed (a RETAIL_PARTNER link on the same company is left out: my first expectation was wrong). Link `direction` is OUTGOING on the company it was recorded on and INCOMING on the other; a name-only link has `otherCompanyId` null. Duplicates: SAME_WEBSITE and SAME_NAME_AND_COUNTRY, the company itself and a merged-away one are not listed, the list is capped at 10 while `possibleDuplicateCount` is the whole number (13 seen). A merged-away company answers 200 with `mergedInto` and every list empty, but **its company page is a 404** (`company/get`), so the card is never shown for it; the survivor lists it under `mergedFrom`. A company with nothing: empty lists, zeros only for counts, nulls for confidence, time, entity and merge. On main: #125 has one former name and one candidate, #20 has 3 duplicates, #105 has 1; identical for all three roles.

**Screen:** the company page's "Entity relationships & duplicate checks" card keeps its rows and open questions and now also shows: the confirmed registry entity (name, jurisdiction, LEI) with registry parents and subsidiaries, or "No registry entity is confirmed yet ... does not mean there are none" and a count of waiting candidates with a link to Entity Resolution; other names with their status badge; group links as a sentence read from this company ("This company is the parent of X" / "X is the parent of this company"), company names link to their page, a name-only link is plain text; merged-in companies; possible duplicates (count, up to 10 listed with reason, "showing 10", "only a hint"). A count or link that is not understood reads Unknown or a neutral line, never 0. A failed identity read shows a general message with "Try again" and the rest of the card stays. New `src/api/identity.js`, `src/format/identity.js`, changed `src/components/CompanyIdentityCard.jsx`.

**UI test (`docs/smoke/l2-ui-smoke.cjs`, 26/26 on the sample database; read-only; needs ids in env CO, OT, SURVIVOR, MERGED_AWAY, PLAIN; paces its sign-ins because of the login limit):** one request per company; entity, parent, subsidiary, candidates, names, links both ways, 10 of 13 duplicates, reasons, Sales identical; merged-away server answer (REAL) and the merged notice (SIM, because the page cannot show it); stand-ins (labelled SIM): unconfirmed with candidates, confirmed with nothing around, unknown link type and direction, markup in a name, a count that is not a number, one duplicate, a 500. Main database: read-only browser look at #125, #20, #105 as Manager and Sales, every non-GET blocked, no 4xx or 5xx. Found and fixed while testing: "1 company share" wording. Not verified: ADMIN in the browser, a real subsidiary or parent on main (none confirmed there), a phone-width layout.

## 2026-12-09: L4c, confirm a researched claim (`POST evidence/claim/verify/`): sample database writes (throwaway companies), read-only look on main. The contact half (`companies/contact/verify/`) is NOT built

**Backend (curl, scratchpad `l4c-curl.py`, on throwaway company #148 with researched claims seeded by `docs/smoke/l4c-seed.py` because the API cannot make them):** Manager confirms: 201, a NEW claim with the same value, source and quoted line plus "Checked by a person: <note>", `VERIFIED`, `enteredById` = the confirmer, `lastVerifiedAt` set; the old claim stays and its `supersededById` points at the new one; the profile then shows the field VERIFIED. Refusals as the note says: the replaced claim 409 "Only a current claim can be confirmed; this one was replaced by a newer claim", the new one 409 "already verified", no quoted line 409 "Only a claim that cites a source, a quoted line and a value can be confirmed", inside a conflict 409 "Decide the conflict first", restricted source 404, unknown 404, Sales 403 (claim untouched), no token 401, GET 405. 400: missing, empty, blank, null or 5,001-character note; missing, 0, text or 1.5 `claim_id`; a broken body. **A NUMBER as the note is accepted (stored as text), like the other number-as-text cases: the screen never sends one.** Parameters in the address with no body are a 400 (no quirk here). Admin was not confirmed on the sample (my script reused a claim an earlier probe had already confirmed). Not tested: a field that needs two source categories, the field-takes-no-person's-entry 409, an erased person.

**Screen:** each researched, unconfirmed claim in the company page's evidence list (and the evidence review screen, which reuses the card) gets a "Confirm this value" button for MANAGER and ADMIN only. It is hidden where the server certainly refuses (replaced, already verified, in a conflict, typed by a person, no source, no value, no quoted line); every other refusal is the server's own message. The form asks what was checked (required, 1 to 5,000 characters, counted as characters), says it records the value as verified by you, replaces the entry in the list (kept in history), cannot be undone, and that a field needing two kinds of source stays unverified until two kinds are confirmed. One request on a double click; a 409, 404 or 403 shows the server's words and offers only a reload; a 5xx or no answer says it may be saved and offers only a reload. Afterwards a success note names the field and the claim list and profile read again. New `src/components/ClaimVerifyForm.jsx`, `src/format/claimVerify.js`, `canVerifyClaim` in `auth/permissions.js`, `verifyClaim` and `announceClaimVerified` in `api/evidence.js`; changed `CompanyEvidenceCard.jsx`.

**UI test (`docs/smoke/l4c-ui-smoke.cjs`, 20/20 on the sample database; REFUSES any API that is not port 8001; makes its own throwaway company #150, seeds its claims, confirms exactly one):** Sales sees no button; the button is on exactly the two confirmable claims (not the one with no quoted line, not the conflicting pair, not the restricted one, which is not listed); form open holds the other buttons; empty, blank and over-long notes refused with no request; Escape closes; ONE request on a double click with only `claim_id` and the note; the server holds the VERIFIED claim and the old one points at it; the list shows the new entry and hides the replaced one; markup in the note stays text; no other write; stand-ins (SIM): a 409, a 500, a 400 on the note; the evidence review screen has the button. Main database: read-only look at company #50 as Admin, Manager (7 buttons each, form opens, cancelled, nothing sent) and Sales (0), no 4xx or 5xx. Not verified: a confirmation on a real researched claim on main (permanent; would need the owner's approval), the two-category rule, a phone-width layout.

## 2026-12-09: L4c, verify a contact (`PUT companies/contact/verify/`): sample database writes (throwaway companies), read-only look on main

**Backend (curl, scratchpad `l4cc-curl.py`, 26/26 on a throwaway company on the sample database; the profile evidence is seeded with `docs/smoke/l4c-contact-seed.py`, then confirmed through `evidence/claim/verify/`):** with no verified evidence the answer is 409 "No verified evidence names this contact's email or phone. Confirm the claim with evidence/claim/verify/ first, once the field has enough source categories"; a researched but UNCONFIRMED value is still 409; after the claim is confirmed the contact is 200 `VERIFIED` with `lastVerifiedAt`, and `contact/get` agrees; asking again renews `lastVerifiedAt`; another contact of the same company with a different email is 409; a contact with no email or phone is 409; Admin works; Sales 403; no token 401; unknown 404; missing, 0, text, 1.5 or null `contact_id` 400; the id in the address with no body is a 400 (no quirk); GET 405. A phone written with a different dialling prefix is a different number (digits are compared), so it stays 409. Edit rule: changing another field keeps VERIFIED; the email in capitals only keeps VERIFIED; changing the email (and a verified contact's phone) sets USER_PROVIDED and clears `lastVerifiedAt`, in the update answer too; the new email then needs its own evidence. Not tested: the second, third and public email and phone fields; a phone with the same digits written differently.

**Screen:** on the contact page MANAGER and ADMIN get "Mark as verified" (or "Renew verification" once verified) beside Edit and Delete; it is disabled with the reason when the contact has no email or phone, and while editing, deleting or another panel is open. The panel says it works only when the company's profile already holds a verified value equal to the contact's email or phone (confirm the claim in the evidence list first) and that nobody can verify on their word alone. One request on a double click (id in the body only); a 409 shows the server's words and can be retried after the evidence is confirmed; a 404 or 403 offers only Close; a 5xx or no answer says it may be saved. On success the badge and "Last verified" update at once with a note. After an edit that changes the email or phone of a verified contact, the page shows the badge going back and a note saying why. New `src/components/ContactVerifyConfirm.jsx`, `verifyContact` in `api/contacts.js`, `canVerifyContact` in `auth/permissions.js`; changed `ContactDetail.jsx`.

**UI test (`docs/smoke/l4c-contact-ui-smoke.cjs`, 16/16 on the sample database; REFUSES any API that is not port 8001; makes its own throwaway company #153 with three contacts and one confirmed claim):** Sales sees no button; a contact with no handle is disabled with the reason; the panel and its rule; Cancel and Escape send nothing; a contact with no evidence gets the server's 409 and nothing changes; ONE request on a double click; the server holds VERIFIED; badge, note, "Renew verification"; editing the email through the screen brings USER_PROVIDED back with the note; no other write left the browser; stand-ins (SIM): a 500 and a 404. Main database: read-only look at contact #1 as Admin and Manager (button, panel opens, cancelled, nothing sent) and Sales (no button), no 4xx or 5xx. Not verified: a real verification on main (permanent in effect: would change a real contact's badge), the Contacts list and company contacts card (they show the badge as before), a phone-width layout.

## 2026-12-09: L3 (people correcting what is known), parts 1 to 3: add a value, close or reopen a gap, reopen a conflict. Part 4 (`expected_updated_at` on five update calls) is NOT built. Sample database writes (throwaway companies), read-only look on main

**Backend (curl on throwaway companies #154 and earlier, scratchpad `l3a-curl.py` 16/16 and `l3b-curl.py` 33/33; gaps cannot be made through the API, so `docs/smoke/l3-seed.py` creates them in the sample database, with `l4c-seed.py` for the researched claims):**
- `POST evidence/claim/create/`: 201, `USER_PROVIDED`, source `USER_ENTRY`, `confidence` null, the note becomes the supporting evidence (optional; blank accepted); `status` and `confidence` in the body are ignored; a value that disagrees with research on a single-value field opens a conflict (seen: business type and office address); a list field takes a list; 409 for a sales field ("set it with profile/field/update"), a computed field and a system field; 404 unknown field or company; 400 wrong type, empty text, null, text over 255, note over 5,000; 12.5 is accepted for a NUMBER field; Sales who neither created nor owns the company 403; no token 401; GET 405; parameters in the address with no body are a 400.
- `PUT research/gap/close/`: RESOLVED, WONT_RESOLVE and OPEN all work and a company-level gap too; the row carries `decidedById`, `decidedByName`, `decidedAt`, `decisionNote` (empty while research closed it, and **after a reopen the last decider and note stay on the row**); the same status again 409 "The gap already has this status"; reopening while an open gap for the same field and reason exists 409; 400 for a missing, blank or 5,001-character note, a bad or missing status, or an id of 0 or text; 404 unknown; Sales (not creator or owner) 403; the address with no body 400.
- `PUT evidence/conflict/reopen/`: a decided conflict becomes OPEN with `earlierDecisions` (outcome, chosen claim, resolution note, who and when, reopened by, reopening note); a still-open conflict 409; again 409; `values=` leaves `earlierDecisions` out; 400 missing or blank note or id 0; 404 unknown; Sales 403; the address with no body 400.

**Screens:**
- Evidence list: "Add a value" (creator, owner, MANAGER, ADMIN) opens a form with every research field that takes a person's entry (100 on the sample; no sales or computed field), a value control that fits the type (number, date, two-letter country, a list of fixed choices, one item per line for lists, a text box otherwise) and an optional "where does it come from" note. It warns before saving: a field that already has a value says a different value opens a conflict and the profile shows NO value until a manager decides; a list field says items are added and a wrong one cannot be removed here. The success note says it is recorded as yours and unverified and, when it may have opened a conflict, says so. The form sends the company id as a number.
- Research gaps card: "Mark as resolved" and "Set aside" on open gaps and "Reopen" on closed ones, for the same people, each with a required note; the row shows "Decided by X on date: note" (or "Last decision" for a reopened gap). The form says closing does not give the field a value. The profile, the brief and the list read again afterwards.
- Evidence conflicts: decided conflicts get "Reopen" (MANAGER, ADMIN) with a required note; reopened conflicts list "Earlier decisions" (what was chosen, why, when, and the reopening) both among the open and among the decided ones.
- New `src/api` calls `addEvidence`, `reopenConflict`, `closeGap`, `announceGapDecided`; `src/format/evidenceAdd.js`; `src/components/DecisionNoteForm.jsx` (shared note form: one request on a double click; a 409, 404 or 403 shows the server's words and offers only a reload; a 5xx or no answer says it may be saved), `EvidenceAddForm.jsx`; changed `CompanyEvidenceCard.jsx`, `CompanyGapsCard.jsx`, `CompanyConflicts.jsx`.

**UI test (`docs/smoke/l3-ui-smoke.cjs`, 33/33 on the sample database; REFUSES any API that is not port 8001; makes its own throwaway company #156 with claims, gaps and a decided conflict):** Sales sees none of the new actions; the field list; refusals on screen with no request; ONE request on a double click for each of the three actions, with exactly the expected body; the server holds USER_PROVIDED, RESOLVED, WONT_RESOLVE, OPEN and the reopened conflict with its earlier decision; a disagreeing value opens a conflict that the page lists; notes stay text; no other write left the browser; stand-ins (SIM): a 409 and a 500 on add, a 409 on a gap. Found while testing: the add form first sent `company_id` as text (the server accepted it): it now sends a number. Main database: read-only look at company #50 as Admin and Manager (add form with 100 fields and the conflict warning, 16 gap buttons, one conflict reopen; each form opened and cancelled, nothing sent) and Sales (none), no 4xx or 5xx.

Not verified: a real add, gap decision or reopen on main (permanent in effect), ADMIN success on the sample, a conflict-reopen refusal for "a newer conflict exists" or "the evidence no longer disagrees", the 409 for an erased person, a phone-width layout. Part 4 (`expected_updated_at`: send the record's `updatedAt` string unchanged on `company/update`, `contact/update`, `note/update`, `action/update` and `action/update_status`; 409 "This record was changed since you loaded it") is still to do and touches five forms.


## 2026-12-09 L3 part 4: `expected_updated_at` on five update calls (sample database only)

New `src/api/stale.js`, `src/components/StaleNotice.jsx`; the five edit forms send the record's `updatedAt` unchanged and treat a 409 "changed since you loaded it" as stale (notice, typed text kept, Save disabled, reload then redo). Curl 30/30 (stale, current, millisecond-cut, text, no zone, null, id only, omitted). UI `docs/smoke/eua-ui-smoke.cjs` 26/26: a second writer changes the record after the page loaded it; one request on a double click; nothing saved; after reload the change saves with the new `updatedAt`; a duplicate-email 409 is not shown as stale.

Not verified: the main database, ADMIN, phone width.


## 2026-12-09 Saved research criteria (`research/criteria/*`, `criteria_id` on `research/run/create`; sample database only)

New `src/api/criteria.js`, `src/format/criteria.js`, `CriteriaPanel.jsx`, `CriteriaForm.jsx`; picker in `ResearchStartConfirm.jsx`; run facts in `RunBody.jsx`. Curl 25/25 (create/defaults/duplicate name any case/validation/403/404/update/delete/list filters). UI `docs/smoke/criteria-ui-smoke.cjs` 20/20: form from the server's options, on-screen refusals send nothing, one request on a double click, only changed fields on edit, duplicate name beside the box, search and depth filter, Sales cannot change the manager's sets but can make and change their own, delete with a confirmation, the run picker sends `criteria_id` as a number (SIM stand-in 409: no run was started). Read-only look on the main database as the three roles: no error, no write.

Not verified: a real run with a set (costs money), the main database's writes, ADMIN success on the sample, phone width.


## 2026-12-09 Import note re-checked (`docs/frontend-changes-import.md`; sample database only)

Already bound in Step 9. `step9-ui-smoke.cjs` 38/38 again; curl probe 7/7 (100 columns accepted, 101 refused, row imported, no research run created, second run 409). Upload help text now mentions the 100-column limit.

Not verified: an import on the main database (paid research auto-start for created companies), progress display on a 1,000-row file.

## 2026-12-10 Stop a research run (`research/run/cancel/`) plus three small items

**Status: `PUT research/run/cancel/` BOUND** (sample database only; MANAGER and SALES; ADMIN not verified).

**Test data:** the sample server has research switched off, so no run can be started through the API. `docs/smoke/cancel-seed.py` writes runs straight into `sample.sqlite3` (it refuses any other database). No worker runs on the sample server, so a seeded run never moves and costs nothing. Every seeded run was cancelled at the end; the sample database holds no active run.

**Backend, curl (scratchpad `cancel-curl.py`, 21/21):**
- Body `{run_id}`. A missing, zero, text, decimal or null id is 400; the id only in the address (no body) is also 400 (no quirk); the text "1" is accepted.
- 200 "Research run cancelled" returns the whole run as `run/get` gives it (steps, cost, criteria fields): status `CANCELLED`, stop reason "cancelled by a person", `finishedAt` set.
- 409 "This research run has already ended" for a second cancel or a finished run; 404 "Research run not found"; GET and POST 405; no token 401.
- Allowed: the person who asked for the run, the company's sales owner, a MANAGER, an ADMIN. **A Sales user who only CREATED the company gets 403** ("Only the person who created this record, the sales owner of its company, a manager or an admin can change it": the message names the creator, the rule does not), and the run stays unchanged.
- Backend code (`ResearchRuns.finish`): steps not yet started become SKIPPED; a CANCELLED run gets **no score and no evidence-threshold gaps**. Evidence already stored stays.

**Screens:**
- `RunStop.jsx`: "Stop research" (red outline) on any PLANNED or RUNNING run, on the company page's Research runs card and in the AI Research run details.
- The confirmation says what stopping means: steps not started are skipped, findings stay, searches already made are still paid for, no score, it cannot be resumed. It has "Yes, stop it" and "Keep it running".
- A ref guard means a double click sends one request.
- After a stop: the run is shown from the answer, "Research stopped." appears, the profile and evidence cards re-read, and the AI Research list re-reads.
- A 409 or 404 re-reads quietly, without a red error. A 5xx or no answer shows the general error, "The run may already have stopped", and "Try again" (a second request is harmless).
- Permission: manager, admin and requester at once; anyone else only after one company read shows they own it. If that read fails, the button stays enabled and the server answers.
- The start warning (`#researchWarning`) now says a finished run saves a profile score when a scoring setup is active, and that a run can be stopped.
- Add company (`#companyNewResearchNote`) says saving MAY start a paid research run, depending on the server, and that it can be stopped on the company page. The app cannot read the server switch (`RESEARCH_AUTO_ON_CREATE`). Imports never start research (contract and `trigger.py`), so the Import screen is unchanged.
- `App.jsx` `REDIRECTS`: the unlinked duplicates `add-company`, `add-contact` and `start-followup` open `company-new`, `contact-new` and `followup-new`, keeping the part after "?". Nothing in the app linked to them.

**UI test (`docs/smoke/stop-ui-smoke.cjs`, 18/18, run twice):**
- Manager, company page:
  - button, confirmation text, and "Keep it running" sends nothing
  - a double click sends ONE PUT with only `{run_id}`, and the card shows Cancelled with no button or spinner
  - the server holds CANCELLED
  - the new start warning (every `run/create` is aborted in the browser; 0 sent)
  - a run cancelled elsewhere first (409) shows Cancelled without an error
  - a finished run has no button
- AI Research: stop from the details; the details and the list row read Cancelled.
- The Add company note, and the three redirects with their address parts. `add-contact?company_id=` arrives with the company chosen.
- Sales:
  - on a company it created but does not own, the button is disabled with the reason
  - on its own company, a stand-in 500 shows the general error without server text, then "Try again" stops it

**Test trap found:** leaving a page while its session swap (single-use refresh token) is still in flight throws the new token away, and the next page gets a 401 and is signed out. Suites must wait for each page to finish loading before the next `goto`.

**Changed:**
- New: `src/components/RunStop.jsx`, `docs/smoke/cancel-seed.py`, `docs/smoke/stop-ui-smoke.cjs`
- `src/api/research.js` (`cancelRun`), `src/auth/permissions.js` (`canCancelRun`)
- `src/components/{CompanyResearchCard,RunDetails,ResearchRunsPanel,ResearchStartConfirm,CompanyNewForm}.jsx`, `src/App.jsx`
- `docs/smoke/research-ui-smoke.cjs` check 2 (not rerun: it needs main-database records)

Lint and build pass.

**Not verified:**
- ADMIN.
- The main database: all its runs have ended, so the button cannot appear there without a real, paid run.
- A real run stopped mid-step: a step already running may still store what it finds.
- Phone width.

## 2026-12-10 Score history on the company page (`scoring/score/get_all/` + `score/get`, list B)

**Backend, curl (scratchpad `hist-curl.py`, 19/19, sample database; throwaway company #167 given two system and two manual scores):**
- Newest first, and rows have no components. Sales reads the same as Manager.
- `scored_by_type` MANUAL or SYSTEM, anything else 400; `priority_tier` filters; `sort_by` takes response names (an unknown one is a 400 "Unsupported column name").
- `page_num` pages and `page` is ignored; a page past the end is a 400; `limit` must be 1 to 100.
- An unknown company is 404, text is 400, a company never scored is 200 with an empty list, no token is 401.
- A server score of a company with no data has no overall number and no tier.
- A Sales user who neither created nor owns the company cannot enter a manual score (403), as already known.

**Screen:**
- "Show score history" under the current score. Nothing is read until it is opened.
- 5 a page, with the shared Pager. A type filter (All, Entered by a person, Calculated by the server) goes back to page 1.
- Each row shows the date, the overall number or "No overall score", the tier, who scored it, the setup version, the research run, the next action and the product.
- A "Current score" pill marks the score the brief names. That is not necessarily the newest row: a later server score never replaces one entered by a person.
- "Show dimensions" reads that score with `score/get`.
- The history reads again when a new score is saved from the card. A page past the end falls back to page 1. An error shows "Try again" and no server text.
- `Dimension` moved to `ScoreParts.jsx`. For a manual score, a dimension with no value reads **"Not scored"** (the server's reason: "Not scored by the person who entered this score"); for a server score it still reads "Not enough data". This also applies to the current score card.

**UI test (`docs/smoke/score-history-ui-smoke.cjs`, 15/15; the first rerun timed out before any check, most likely the sample sign-in limit after back-to-back runs, and the next run passed):**
- Closed with no request, then opened with one request (company, page 1, limit 5).
- Six scores, newest first like the server; the current pill on the newest manual score, not the newest row.
- A server score with no overall number; a manual row with its number, tier, person and product.
- Page 2; the manual filter; dimensions (11, six at 90, five "Not scored"); hide.
- Scoring from the card raises the count to 7 at once.
- Stand-ins: a 500 with no server text, then "Try again"; an empty answer.
- Hide.
- The suite deletes its company at the end, but the scores stay (they are permanent).

**Main database, read-only (every non-GET blocked), #50 as ADMIN, MANAGER, SALES:** one score, marked current, 11 dimensions, no 4xx or 5xx. Main holds at most one score per company today.

**Changed:**
- New: `src/components/ScoreHistory.jsx`, `src/components/ScoreParts.jsx`, `docs/smoke/score-history-ui-smoke.cjs`
- `src/components/CompanyScoreCard.jsx`, `src/api/scoring.js`
- `docs/smoke/score-real-ui-smoke.cjs` (expects "Not scored" on a manual score; not rerun)

Lint and build pass. **Not verified:** phone width.

## 2026-12-10 Company timeline on the company page (`notes-actions/timeline/get_all/?company_id=`, list B)

**Backend, curl (scratchpad `ctl-curl.py`, 13/13, sample database, throwaway company with Anna and Ben):**
- With `company_id` only, the list holds every contact's items and the company's own (`contactId` and `contactName` null): a note with no contact (made by Sales, accepted) and a follow-up with no contact.
- After Ben is deleted, his note stays, with his name.
- Newest first by default; `sort_order=asc` reverses. `kind=NOTE` narrows; lower case is a 400. Sales reads the same.
- `company_id` with that company's contact gives only that contact's items; a contact of another company is a 400 "This contact does not belong to this company".
- Neither id is a 400. An unknown or deleted company is a 404. A page past the end is a 400.

**Screen:**
- `ContactTimeline.jsx` takes `scope="company"` (`CompanyTimeline.jsx` gives it the page's company id) and asks with `company_id` only.
- Each item starts with "About <contact>" (a link to the contact page) or "About the company (no contact)". The title is "Company timeline", and the description says it covers all contacts, including removed ones.
- Kind filter, order and paging are the same as on the contact page (10 a page).
- Read-only for now: no Add note, Edit or Delete on this card.
- Mounted in `#companyTimelineRoot`, inside `#companySections`, after the engagement summary.

**UI test (`docs/smoke/company-timeline-ui-smoke.cjs`, 15/15):**
- The request (company_id only, desc, page 1, 10); placement; the server's order; title.
- No write buttons; oldest first; the no-contact line; the contact link; the removed contact's name.
- Page 2; the follow-ups filter; a stand-in 500 and "Try again".
- The contact page still asks with `contact_id` only and keeps Add note, Edit and Delete, without "About" lines.

`k24-ui-smoke.cjs` 10/10.

**Main database, read-only (every non-GET blocked), ADMIN, MANAGER, SALES:** #50 shows 3 items (suggestion decisions and a follow-up), #26 shows 16 follow-ups over two pages, every item with an "About" line, and no 4xx or 5xx.

**Changed:**
- New: `src/components/CompanyTimeline.jsx`, `docs/smoke/company-timeline-ui-smoke.cjs`
- `src/components/ContactTimeline.jsx`, `src/api/timeline.js`, `src/App.jsx`, `src/page-content/company.html`

Lint and build pass.

**Not verified:**
- Phone width.
- Re-reading after a change elsewhere on the page (a reload is needed).

## 2026-12-10 Notes on a company without a contact (company timeline: Add note, Edit, Delete; list B)

**Backend, curl (scratchpad `cnote-curl.py`, 9/9, sample database):**
- Without `contact_id`, or with `contact_id: null`, the server answers 201 and stores a note about the company (`contactId` null).
- A note about the company's own contact works.
- A contact of another company is a 409 "The contact must belong to the same company as the note"; a deleted contact is a 400 "No active contact has this id".
- Only the author may edit or delete (a manager gets 403), and editing a company-only note keeps it without a contact.
- `note/update` with `contact_id` MOVES a note to that contact. The screen never offers this.

**Screen:**
- The company timeline has the same Add note, Edit and Delete as the contact page; Edit and Delete appear only on the signed-in user's own notes.
- Add note there has an "About" choice: "The company (no particular contact)" first, then the company's contacts by name, with Do-not-contact people marked. The list holds at most 100, read once when Add note is first opened.
- If the contacts cannot be read, the form says the note will be about the company.
- `createNote` leaves `contact_id` out for a company note and sends both ids as numbers.

**UI test (`docs/smoke/company-notes-ui-smoke.cjs`, 14/14):**
- Another person's note has no buttons. The About list, read once.
- A double click saves ONE company note (no `contact_id`, `company_id` a number), shown "About the company (no contact)".
- A second note does not read the contacts again. A note about Anna sends her id.
- Edit sends `note_id`, the text and `expected_updated_at`, never a contact, and the note keeps its "About".
- Delete, behind the confirmation.
- A stand-in contacts failure saves a company note.
- The contact page has no About choice and still sends its contact.
- The server holds exactly the expected notes, none about the Do-not-contact person.

The first run caught the company id going out as text (`"175"`): fixed. `company-timeline-ui-smoke.cjs` check 5 was updated (it expected no Add note) and passes 15/15; `k24-ui-smoke.cjs` 10/10.

**Main database, read-only, #26, ADMIN, MANAGER, SALES:** Add note shows 11 choices (the company and 10 active contacts), and Cancel closes it. Nothing was saved, and there was no 4xx or 5xx.

**Changed:**
- New: `docs/smoke/company-notes-ui-smoke.cjs`
- `src/components/ContactTimeline.jsx`, `src/components/ContactNoteForm.jsx`, `src/api/notes.js`
- `docs/smoke/company-timeline-ui-smoke.cjs`

Lint and build pass.

**Not verified:**
- Phone width.
- A company with more than 100 contacts.

## 2026-12-10 Replies to notes (`note/create` with `parent_note_id`, `note/get_all?parent_note_id=`; list B)

**Backend, curl (scratchpad `reply-curl.py`, 14/14, sample database):**
- Sales replies to a Manager's note: 201. Any signed-in person may reply.
- The reply's `contactId` is null unless one is sent: it does NOT inherit the parent's contact. A reply may name another contact of the same company (201; not offered on screen).
- A reply to a reply is a 409 "Replies go one level deep: reply to the original note instead".
- A parent in another company is a 409 "The parent note must belong to the same company as the note". An unknown parent is a 400 "No active note has this id".
- A reply to a company-only note works. The type is as sent (default GENERAL).
- The parent's `replyCount` counts the replies. `note/get_all?parent_note_id=` lists the thread (`sort_by=createdAt&sort_order=asc` works; an unknown sort is a 400; text for the parent is a 400). Sales reads the same.
- A parent with replies cannot be deleted (409). The author edits and deletes their own reply.
- A reply after the parent's contact was deleted is accepted.

**Screen:**
- Every top-level note in both timelines (contact page and company page) has "Reply". Reply entries have none.
- The reply form (`#replyForm`) says "Reply to this note (about <contact>)" and sends `parent_note_id`, `company_id` and the parent's contact as numbers (no contact for a company note). While it is open, the other buttons are held.
- After saving: "Reply added." and the history is read again. The parent shows its count, and the reply appears as its own "Reply" entry, which its author can edit or delete.
- "Show the reply" or "Show N replies" (`NoteThread.jsx`) reads the thread, oldest first: type, status, text, date, author and contact. A failure shows "Try again" and no server text.

**UI test (`docs/smoke/reply-ui-smoke.cjs`, 14/14):**
- Reply on own and others' notes; the heading; held buttons.
- A double click sends ONE reply with the right ids; the parent count and "Show the reply"; the reply's own entry (Edit, no Reply).
- The thread request and its content.
- Stand-ins: a 409 (reason shown, text kept, nothing saved); a 500 on the thread, then "Try again".
- The company timeline: a reply to a company note sends no contact, and the server counts it.

Reruns: `company-notes-ui` 14/14, `company-timeline-ui` 15/15, `k24-ui` 10/10 (run alone; run straight after the others it timed out at sign-in).

**Main database:** no visible notes (all 132, including 9 replies, belong to deleted companies or contacts), so there was no read-only look.

**Changed:**
- New: `src/components/NoteThread.jsx`, `docs/smoke/reply-ui-smoke.cjs`
- `src/components/ContactTimeline.jsx`, `src/components/ContactNoteForm.jsx`, `src/api/notes.js`

Lint and build pass.

**Not verified:**
- Phone width.
- More than 100 replies on one note (the first 100 are shown, with a line saying so).

## 2026-12-11 Notes tied to a follow-up (`note/create` with `action_id`, `note/get_all?action_id=`; list B)

**Backend, curl (scratchpad `link-curl.py`, 11/11, sample database):**
- Sales ties a note to a follow-up: 201, `actionId` set. A company-only note can be tied to a follow-up with no contact.
- A note about Anna can be tied to Ben's follow-up (201; not offered on screen).
- A follow-up of another company is a 409 "The action must belong to the same company as the note". An unknown or deleted follow-up is a 400 "No active action has this id". Text for the id is a 400.
- A CANCELLED follow-up is accepted.
- `note/get_all?action_id=` lists the tied notes (sort createdAt desc works).
- `note/update` moves the link (another id) or removes it (null); another company's follow-up is a 409 there too.
- A note keeps its `actionId` after its follow-up is deleted, and the list for that id still answers it.
- **The timeline's note items carry no `actionId`**, so the timelines cannot show the link.

**Screen:** "Notes on this follow-up" at the end of the follow-up page (`FollowupNotes.jsx`):
- The tied notes, newest first (at most 100; replies marked "Reply"): type, status, text, date, author, "about <contact>" or "about the company".
- "Add note" for every signed-in person opens the note form (`#actionNoteHeading`: "Note on this follow-up (about X)"). The note is about the follow-up's contact, or the company when there is none, and is also listed in the timelines.
- Editing and deleting stay in the timelines; they never send `action_id`, so the link is kept.

**UI test (`docs/smoke/action-notes-ui-smoke.cjs`, 14/14, signed in as Sales):**
- The list request; an existing tied note.
- The form heading; a double click sends ONE note with `action_id`, the contact and the company as numbers.
- "Note added." and the new note first; the server count; the note in the contact's timeline.
- An empty follow-up; a company follow-up sends no `contact_id`.
- Stand-ins: a 400 on `action_id` (not-found warning, text kept, Save disabled); a 500 on the list ("Try again", no server text).

Reruns: `reply-ui` 14/14, `company-notes-ui` 14/14. Lint and build pass.

**Main database:** read-only look at follow-up #207 as ADMIN, MANAGER and SALES: "No note is tied", the form opens "(about the company)", every write blocked, no 4xx/5xx.

**Changed:**
- New: `src/components/FollowupNotes.jsx`, `docs/smoke/action-notes-ui-smoke.cjs`
- `src/components/FollowupDetail.jsx`, `src/components/ContactNoteForm.jsx`, `src/api/notes.js`

**Not verified:**
- Phone width.
- More than 100 notes on one follow-up.
- `followup-detail-ui-smoke.cjs` (it hard-codes port 8000; not rerun).

## 2026-12-11 Rename yourself, and the header follows (`PUT auth/user/update/`, own account, name only; list B)

**Backend, curl (scratchpad `rename-curl.py`, 13/13, sample database, Sales account, name restored):**
- Sales renames themselves: 200. The name is trimmed; `auth/me/` and `auth/user/get_all/` show it at once.
- Refused with a 400 on `name`: blank, spaces only, null, a number ("Must be text"), 256 characters. 255 characters and Unicode are accepted.
- Sales renaming someone else, or changing their own role: 403 "Only an ADMIN can change other accounts; you can change your own name".
- Only the id: 400 "Provide at least one field to change". The address with no body: 400.

**Screen:**
- Settings > "Your name" (`MyNameCard.jsx`, every role): the current name, the email shown read-only, "Save name" disabled until something changed.
- The name is checked on screen (blank, over 255 characters), and only `{target_user_id, name}` is sent, once.
- Afterwards "Your name is now X." appears. The header chip, the greeting and the "me" labels change at once (`patchCurrentUser` in `auth/session.js`, no extra `auth/me/`), and the people pickers read the names again (`forgetUsers`).
- An ADMIN editing their own row in Settings > Users gets the same header refresh.

**UI test (`docs/smoke/my-name-ui-smoke.cjs`, 14/14):**
- The card content; no Users card for Sales.
- Blank and 256 characters refused with no request.
- A double click sends ONE request with the trimmed name; the chip changes without `auth/me/`; the server holds the name.
- The greeting, the Add company owner, and the name after a reload.
- Stand-ins: a 400 on name (shown beside the box, chip unchanged) and a 500 (general error, text kept).
- An admin renaming themselves in Users: the chip and the card follow.
- Both names are put back in `finally`.

Rerun: `step3-ui` 20/20. Lint and build pass.

**Main database:** read-only look at Settings as ADMIN, MANAGER and SALES: the name box equals the chip, Save is disabled, every write is blocked, no 4xx/5xx.

**Changed:**
- New: `src/components/MyNameCard.jsx`, `docs/smoke/my-name-ui-smoke.cjs`
- `src/auth/session.js`, `src/components/UserManagementCard.jsx`, `src/page-content/settings.html`, `src/App.jsx`

**Not verified:**
- Phone width.
- Other open tabs of the same person (they show the new name after a reload).

## 2026-12-11 Scoring setup screen (`scoring/config/get_all`, `activate`; list B)

**Backend, curl (scratchpad `cfg-curl.py`, 18/18, sample database, drafts seeded with `docs/smoke/scoring-config-seed.py`):**
- The list is newest version first and every role reads it. A draft has no approver. `status=DRAFT` filters; `draft` (lower case) is a 400 listing the allowed values.
- `sort_by=version asc` works; an unknown sort is a 400 "Unsupported column name". `get`: unknown 404, text id 400.
- Activate:
  - Sales and Manager: 403.
  - Weights adding up to 90: 409 "The weights must add up to 100". No formula: 409 "A scoring config needs a formula description before it can be active".
  - The active setup: 409 "Only a DRAFT scoring config can be activated". Unknown: 404. Address with no body: 400.
  - None of these refusals changed anything.
  - Admin on a ready draft: 200, ACTIVE, approver set. The old one becomes RETIRED, and a retired one cannot be activated again (409).
  - Existing scores keep their `configVersion`.

**Screen:** Settings > "Scoring setup" (`ScoringSetupCard.jsx`):
- The active version and who approved it, or a red line if none is active.
- Every version with its status pill and the approved or drafted date.
- "Show details": the formula, the eleven weights with a total (red if not 100), the priority levels, and the minimum known dimensions.
- ADMIN only: "Activate" on drafts. It is disabled with the reason for a draft that cannot be activated (weights total, missing formula), which is fixed in the backend admin site.
- The confirmation says:
  - which version takes over and that every new score (manual, "Score this company", and the one after a research run) uses it;
  - that the current version is retired for good, and old scores keep their version;
  - that it cannot be undone. It needs a tick.
- One request on a double click. A 409 shows its reason; a 5xx or no answer says it may have been activated and disables Yes. On success "Version N is now the active scoring setup." and the list is read again.

**UI test (`docs/smoke/scoring-setup-ui-smoke.cjs`, 14/14):**
- Sales: all versions in order; no Activate; details correct.
- Admin: Activate only on drafts; both broken drafts disabled with their reasons.
- The confirmation text and the tick; "Keep the current setup" sends nothing.
- Stand-ins 409 and 500 change nothing on the server.
- A real activation: one request; the list shows new ACTIVE and old RETIRED; the server agrees.

Lint and build pass.

**Main database (read-only, three roles, every write blocked):**
- "Active now: version 3, approved by Owner on Dec 10, 2026, 3:22 AM". Versions 3, 2 and 1; no drafts, so no Activate button. Weights total 100%. No 4xx/5xx.
- This also answers list A item 4 (v3 active on main): the screen reads it correctly.

**Sample database state:** its active setup is now a seeded copy with the same weights; several broken drafts remain.

**Changed:**
- New: `src/components/ScoringSetupCard.jsx`, `docs/smoke/scoring-config-seed.py`, `docs/smoke/scoring-setup-ui-smoke.cjs`
- `src/api/scoring.js`, `src/auth/permissions.js`, `src/page-content/settings.html`, `src/App.jsx`

**Not verified:**
- Activation on main (permanent; no drafts exist there).
- Phone width.

## 2026-12-11 "Export schema" on the field schema screen (no new endpoint; list B)

**What it is:** a CSV file made in the browser from the dictionary fields the screen already read (`dictionary/field/get_all/`). No export endpoint exists, and none is needed: exporting asks the server nothing.

**Screen:**
- "Export schema" sits beside the filters in `SchemaPanel.jsx`; the static, always-disabled button in `schema.html` is gone.
- It saves the fields SHOWN, in screen order: `tanshu-field-schema.csv`, or `tanshu-field-schema-filtered.csv` when a search or filter is on.
- Columns: Group, No., Field, Key, Filled by, Data type, Several values, User entry allowed, Status, Choices (joined with "; "). Design notes are added only while "Show design notes" is ticked, because they are internal.
- The count line says what Export saves. The button is disabled when nothing is shown.

**Shared helper `src/format/csv.js`:** every cell is quoted with quotes doubled; a cell starting with = + - @ tab or CR gets a leading quote mark (formula injection); CRLF line ends; UTF-8 with a byte-order mark. The scoring queue CSV now uses it too (same output).

**Tests:**
- `docs/smoke/schema-export-ui-smoke.cjs` 9/9 on the sample and 9/9 read-only on main (178 fields). It checks:
  - no dead header button; the file name, BOM and header;
  - one row per field in screen order; no server request; the row content;
  - the filtered file; the notes column on and off; disabled when nothing matches;
  - a stand-in field full of formula-like texts, every one neutralised.
- `schema-ui-smoke.cjs`, updated (count line, Export enabled): 29/29 read-only on main.
- `step7-ui` 25/25 (queue CSV).
- Lint and build pass.

**Changed:**
- New: `src/format/csv.js`, `docs/smoke/schema-export-ui-smoke.cjs`
- `src/format/schema.js`, `src/components/SchemaPanel.jsx`, `src/page-content/schema.html`, `src/format/score.js`, `src/components/ScoringQueuePanel.jsx`, `docs/smoke/schema-ui-smoke.cjs`

**Not verified:**
- Opening the file in Excel or Numbers (the tests read it back as text).
- Phone width.

## 2026-12-11 The ten stale write suites brought up to date (sample database only; last item of list B)

No app code changed. The older suites that write data had fallen behind the screens and depended on records in the MAIN database. Since today every one of them:
- runs only against the throwaway sample database (`API_URL` defaults to port 8001; any other port stops the suite before it writes anything);
- uses a web server on port 5175 by default;
- creates its own throwaway companies, contacts and follow-ups, and deletes the companies at the end (which hides their contacts and follow-ups too). The suites that compare records report the pre-existing ones identical.

**Results (final runs):**

| Suite | Result | What changed |
|---|---|---|
| `company-create-ui-smoke.cjs` | 27/27 | the owner is a people picker (first choice "<name> (you)"); waits for "Loading…" to go |
| `company-edit-ui-smoke.cjs` | 34/34 | own TARGET (by Sales) and OTHER (by Admin) companies; ignores `expected_updated_at` when comparing bodies but checks it was sent; owner choices keep / other people / none; the facts check looks only inside the header |
| `company-delete-ui-smoke.cjs` | 32/32 | new wording ("can undo the delete right after it", "those warnings are hidden too") |
| `contact-delete-ui-smoke.cjs` | 33/33 | own companies; checks that an OPEN follow-up BLOCKS the delete, then cancels it through the API and deletes; drafts no longer block |
| `contact-delete-curl.sh` | all as expected | own companies; case 21 (open follow-up) is now a 409; 21b deletes after cancelling |
| `followup-create-ui-smoke.cjs` | 47/47 | own companies and contacts, including a Do-not-contact one; assignee `me` = "Me (<name>)" |
| `followup-status-ui-smoke.cjs` | 43/43 | a throwaway pool of 11 follow-ups in every status plus a Do-not-contact contact (it no longer uses #10 to #22 on main); `expected_updated_at` handled as above |
| `profile-edit-ui-smoke.cjs` | 45/45 | the stage is a dropdown (it chooses "Quotation"); amounts: 12345678901234.567891 refused, 999999999999.99 saved |
| `companies-list-real-smoke.cjs` | 23/23 | the ground truth asks for newest first like the screen; columns since K2.2 (Contacts, Current score, Created by) |
| `contacts-list-real-smoke.cjs` | 28/28 | one filter box per field (K2.1), checked one by one and in two combinations, with the dedicated parameters (no `filter_key`); the Company cell shows the owner; DELETES its company at the end (it used to leave the data on purpose) |
| `profile-clear-ui-smoke.cjs` | 33/33 | port guard only |

**Found on the way:** `companies/contact/delete/` with the `contact_id` in a JSON body now answers 400. The old quirk (accepted) is gone.

**Not rerun:** the read-only suites that were already brought up to date on 2026-12-09. `engagement-ui-smoke.cjs` and `followup-detail-ui-smoke.cjs` still hard-code port 8000; they were not run.

## 2026-12-11 The newer sales field types on the company profile (`profile/field/update/`, `clear/`; list A item 1)

**Sample database refreshed first.** The sample server on 8001 was restarted (it was running backend code from 2026-12-09). `docs/smoke/dictionary-sample-seed.py` reloaded the backend's dictionary file into `sample.sqlite3` (24 changed rows, `internal.lead_source` added) and approved every DRAFT row as the sample admin except the six score fields the file retires. On main the owner did that approval in the admin site. The sample's sales fields now match main: 14 TEXT, 9 LONG_TEXT, 3 LIST, 2 NUMBER, 2 DECIMAL, 1 DATE, 1 ENUM.

**Backend alone (curl on the sample; scratchpad `ptype-curl.py`, `plist-curl.py`):**
- LONG_TEXT: trimmed, line breaks kept, 1 to 20,000 characters counted as code points (an emoji is one); blank and 20,001 are 400.
- ENUM (`internal.lead_source`): the exact code from `enumValues` only; lower case is 400 with the allowed list; surrounding spaces are trimmed; a list is 400 "must be text"; clear works.
- LIST of MANY: items 1 to 255 characters, numbers accepted, an empty list or an empty item 400. **Every update ADDS the sent items to the stored list** (matched ignoring case and spacing). **`clear/` answers 200 "Field cleared" but removes nothing**, and no call removes one item. Written up in `docs/backend-requests.md`.
- The update and clear answers carry the whole field, `enumValues` included.

**Screen (`ProfileFieldEditor.jsx`, `format/profileEdit.js`):**
- A choice is a dropdown of the dictionary's choices in its order, shown by name ("Trade fair"). A stored code no longer on the list stays as a labelled first option.
- Long text is a six-line box. The limit is checked on screen in code points, with the count.
- A list shows the stored items, an EMPTY box for new items (one per line), and "Add to the list". It sends only items not already there and says how many were skipped. It has no "Clear value", because the server cannot empty a list.
- 31 sales fields now have Edit, up from 9.

**Tests:**
- `docs/smoke/profile-types-ui-smoke.cjs`: 21/21 on the sample (one throwaway company, deleted). Includes two stand-ins: a refused choice, and an old code.
- Reruns: `profile-edit-ui` 45/45 and `profile-clear-ui` 33/33 (both now read the set of editable fields from the server); `step11-ui` 27/27.
- Read-only look on MAIN #50 as ADMIN, MANAGER, SALES (every write blocked in the browser): 31 Edit buttons; the three editors open for ADMIN and MANAGER; all disabled for SALES, who neither created nor owns #50. No error.
- Lint and build pass.

**Not verified:** phone width of the choice and long-text editors (the list editor fits at 375px); a real save on main.

## 2026-12-11 Lead source: import field and "Prospects by source" on the dashboard (list A item 2)

Backend note: `docs/frontend-changes-lead-source.md`. The profile dropdown for `internal.lead_source` was built in item 1.

**Backend alone (curl on the sample; scratchpad `lead-curl.py`):**
- `companies/dashboard/get/` has `prospectsBySource` `{days: 30, since, total, bySource: [{value, count}], notSet}`. `bySource` lists every choice in dictionary order, zeros included. The total equals the sum plus `notSet`.
- A "Prospect source" column is suggested for `lead_source`, and a mapping with it is accepted.
- Rows: `TRADE_FAIR` is taken; "Trade fair", "referral" and "Cold call" are ERROR rows on `lead_source` naming the allowed codes; an empty cell becomes IMPORT.
- Imported companies carry the value on the profile, and the dashboard counts them at once.
- `company/create` sets no lead source.

**Screen:**
- Import mapping: a "Lead source" row after "Expected order date". Its codes are read from the field dictionary (`fetchField`) and shown with their names. If they cannot be read, the row says the server will name them.
- Dashboard: a "Prospects by source" card shows the six choices plus "Not set", with counts, share of the period's total and bars. Without the block it reads "Not available from the server".
- The sample "Buyer discovery" chart and its Demo notice are gone. The dashboard has no sample content left.

**Tests:**
- `docs/smoke/lead-source-ui-smoke.cjs`: 13/13 on the sample. It imports three throwaway companies and deletes them. Stand-ins: no block, an empty period, an unreadable dictionary.
- Reruns: `step9-ui` 38/38, `step11-ui` 27/27.
- Read-only dashboard look on MAIN as three roles: the counts equal the server (9 new companies, all not set). No error, nothing written.
- Lint and build pass.

**Not verified:** an import on main (an upload is stored even before it runs); phone width of the card.

## 2026-12-11 The research evidence threshold is applied (`research/criteria/options/get/`; list A item 3)

Backend note: `docs/frontend-changes-threshold.md`. On the sample AND on main (read-only GET), all three `evidenceThresholds` answer `enforced: true`.

**Screen:** the note under "Evidence threshold" on the saved research choices form follows the chosen option. When the server marks it applied, the note says what happens when a run ends:
- "Any source": nothing extra.
- "Prefer corroborated": a research gap for each field the dictionary wants from two kinds of source that rests on one.
- "Two independent sources": a gap for every field the run found that rests on one kind of independent source.

It also says that a stopped run applies nothing and that a field's verification status never changes. If the server marks a choice not applied, the old "saved but not applied yet" text shows. The gaps themselves are ordinary OPEN gaps with reason NEEDS_VERIFICATION, which the gap card and evidence review already show, so nothing else changed.

**Tests:**
- `docs/smoke/criteria-ui-smoke.cjs`: 21/21 on the sample. Check 3 now reads the note for all three choices, plus a stand-in with `enforced: false`.
- Read-only look on MAIN as ADMIN, MANAGER, SALES: the new form shows the note; nothing written.
- Lint and build pass.

**Changed:** `src/format/criteria.js` (`THRESHOLD_EFFECT`, `thresholdNote`), `src/components/CriteriaForm.jsx`, `docs/smoke/criteria-ui-smoke.cjs`.

**Not verified:** a real research run that raises such a gap (it costs money).

## 2026-12-11 The screens against scoring setup v3 and the filled score fields (list A item 4; backend `b851357`)

**Main, read only.**
- Setup v3 has been ACTIVE since 2026-12-10, approved by Owner. Weights: Product 18, Sourcing 14, Channel 12, Company 10, Growth 10, Decision-maker access 10, Market 8, Relationship 8, Price 6, Sustainability 4, Data and evidence confidence 0. At least 6 dimensions must have data. Levels: High 70, Medium 40.
- v3's description says "No priority tiers", which contradicts its levels; written up in `docs/backend-requests.md`.
- The backend's scoring engine counts only dimensions with weight > 0 towards the minimum.
- `profile/get` on #50 has the nine score fields filled (INFERRED) and still lists the six retired ones, empty.

**What was out of date and is fixed:**
- Company page tiles: "Buying intent" (retired) is replaced by "Buying signal".
- The score list drops the five retired fields it still named. It now shows Sales Priority, Product fit, Decision-maker accessibility, Last researched date and Research status. Sales Priority and Research status are shown in words ("Low", "Finished").
- The section notes no longer say the server has calculated nothing, or that research fills the recommended action fields: those are SALES fields since the dictionary update.
- The manual score form reads the active setup. It shows the version, the minimum, each dimension's weight, and "not counted (weight 0)". It refuses too few counted dimensions on screen. If the setup cannot be read, the server decides as before.

**Tests:**
- `docs/smoke/scoring-v3-ui-smoke.cjs`: 10/10 on the sample, with v3's weights as a labelled stand-in.
- `step8-ui`: 29/29.
- `company-sections-ui` (READ_ONLY) on MAIN: 32/32.
- Read-only look on MAIN #50 as ADMIN, MANAGER, SALES: all as expected, nothing written.
- Lint and build pass.

**Not verified:** a real manual score under v3 on main (it would be permanent).

## 2026-12-14 Dictionary v3 checked on main (list A item 5, read only)
Main has 179 fields: 178 approved and one draft, `company.employee_band` (8 bands, two source categories). The draft already shows on the company profile as "Unknown" with a "Draft field" tag (Sales, #50): the screen copes, nothing written. Registry facts (legal name, LEI, registration number) need one source category again. The pasted Admin password answered 401, so only Sales was checked.

## 2026-12-14 Forgotten password by email (`auth/password/forgot/`, `auth/password/reset/`; sample database)
Two public screens: `/forgot-password` (reached from "Forgot your password?" on the sign-in page) and `/reset-password?uid=&token=` (opened from the email). curl: 30 of 30 in three stages (the forgot limit is 5 an hour and the reset limit 10 an hour per address, so the sample server was restarted between stages). UI: 29 of 29 (`docs/smoke/password-reset-ui-smoke.cjs`).

What was seen: the same 202 message for known and unknown emails and no mail for an unknown or deactivated one; the one-use link; weak passwords refused with the link kept; the link dead after a sign-in, a use or a deactivation; every session of the account ended by a reset; the token never in the console, `localStorage` or (after loading) the address bar.

Not verified: a real mail server, the live site, the main database, a phone-width screen. The owner must give the backend developer the live reset page address (`https://tanshuai.checkour.work/reset-password`) for `PASSWORD_RESET_URL`, and a mail server.

## 2026-12-14 Send an email follow-up (`notes-actions/action/send/`; sample database)
"Send email" on the follow-up detail, for an open or in-progress EMAIL follow-up, behind a confirmation that names the recipient and shows the subject and message as they will go out. curl 37 of 37, UI 30 of 30 (`docs/smoke/followup-send-ui-smoke.cjs`), `closedby-ui` 10/10 and `followup-status-ui` 43/43 rerun. On the sample server mail is written to files, so nothing was really sent.

Seen: the refusals (draft, other channel, no contact, no email, Do not contact, no subject or message, a subject with a line break, already done, changed since read), 403 for a person who is neither creator nor assignee, 404, the id only in the address = 400; one request on a double click; the mail file has the contact as To, the sender as Reply-To and the subject and message as written; the follow-up becomes Done with outcome "No response" and `sentAt`; `sentAt` survives a reopen. Also seen: the server now refuses to create, edit or open a follow-up for a Do-not-contact contact (409), while logging a done activity is still accepted.

Not verified: a real mail server (503 is a stand-in), the main database, ADMIN in the browser, phone width.

## 2026-12-14 Timing and approach suggestions (backend `ef26ba0`; sample database)
New research rules make TIMING suggestions (a recent company event, the researched buying trigger) and APPROACH suggestions (a trade fair that is not over). The company page's Suggestions card already showed both types; the only change is that a plain-date timing (a trade fair's `2027-02-05`) now reads as a date. The research engine cannot run on the sample server, so `docs/smoke/timing-sample-seed.py` imitates the rule output there.

UI 18 of 18 (`docs/smoke/timing-ui-smoke.cjs`): the type, priority, reason, timing, rule name and evidence show; the type filter and search work; accepting one made a Draft follow-up with the suggestion's title and the hint's priority; dismissing needs a reason. Read-only look on main #50 as Sales: no error (main has no timing suggestions yet, since no run has finished since the rules were added).

Not verified: a real research run producing these suggestions (costs money), ADMIN, phone width.

## 2026-12-14 Employee-count band (`company.employee_band`, backend `6b48cfc`; sample database, no app code changed)
A new researched field with eight ordered bands. The profile card shows its value as written and offers no Edit (research-owned); "Add a value" offers a drop-down of exactly the eight bands and the server refuses anything else (400 naming the bands). UI 11 of 11 (`docs/smoke/employee-band-ui-smoke.cjs`) after reloading the sample dictionary. On main the row is still a draft (Unknown, "Draft field" tag): the owner approves it in the admin site.

Not verified: a value written by a real research run (costs money), ADMIN, phone width.

## 2026-12-14 Commercial fit on the company page (`scoring/fit/score/get_all/`, `config/get/`, `score/create/`; backend `cfc1f58`; sample database)
A "Fit with what Tanshu wants" card after the Profile score card: the newest stored fit score, "Show the rules" (the active setup's weights, wanted sizes and prices, minimum, approver) and "Check fit", which stores a new fit score and shows its five criteria. Fit is separate from the profile score and the opportunity score and the card says they are never added together. curl 38 of 38 (including activation, which has no screen yet), UI 22 of 22 (`docs/smoke/fit-ui-smoke.cjs`).

Seen: an unknown criterion is "Not known", never 0, and is not counted; a score of 0 is real and shows as 0; overall is "No fit score" when too few criteria are known; Sales can calculate only for their own companies; a stand-in with no active setup disables the button and says so. The server sends the criteria only for a score just created, so the stored latest shows the server's explanation sentence instead. Read-only look on main as Sales: no active setup, nothing written.

Not verified: Admin in the browser, a real setup on main, phone width. The Settings screen to activate a fit setup is the next step.

## 2026-12-14 Fit setup activation screen (scoring/fit/config/get by id, activate) - sample database
Settings > "Commercial fit setup" (`FitSetupCard`). UI 14/14 (`docs/smoke/fit-setup-ui-smoke.cjs`): Sales sees versions newest first, details (rules, five weights totalling 100%, wanted sizes/prices, minimum) and no Activate; Admin sees Activate on drafts only; weights at 90% and a missing description are blocked with a reason; the confirmation names both versions and needs a tick; stand-in 409 shows the server reason, stand-in 500 says it may have been activated; a double click sends one request (`fit_config_id` as a number); the list re-reads and the server agrees. No list endpoint exists (ids are probed). Not tried on main (no fit setup there; activation is permanent).

## 2026-12-14 Workflow stage counts (companies/workflow/summary/get) - BOUND, read-only
`WorkflowCounts` fills a list in each of the eight stage cards on `/workflow`. UI 16/16 on the sample database and 16/16 read-only on main as Sales (non-GETs blocked): each card equals the server's block; products, scoring records and open follow-ups agree with their own screens' endpoints; odd values read "Unknown" (stand-in); a 500 stand-in shows a general message and Try again; nothing written. Fake percentage bars removed from the page.

## 2026-12-16: company/create optional brand, contact, notes and objective (backend 0f1973d)
Sample database only (port 8001). curl 13/13 (scratchpad script): all fields stored (contact, meeting note, brand alias, website taken from the matching email domain), bad values are 400 on their own field, name-only create unchanged.
UI: `docs/smoke/company-intake-ui-smoke.cjs` 11/11, `docs/smoke/company-create-ui-smoke.cjs` 27/27. Lint and build pass. Not verified: main, live, phone width.
