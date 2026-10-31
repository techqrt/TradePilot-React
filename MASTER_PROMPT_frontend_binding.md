# MASTER PROMPT: Bind the TradePilot API to the React UI (smoke test, one endpoint at a time)

Place this file in the root of the React project copy (`tanshu-react-conversion`, the directory you work in) and give it to Claude Code as the first message. It is self-contained: it does not need the backend repository's files, only a running backend.

---

## 0. Role

You are a senior frontend engineer wiring an existing React 18 + Vite + react-router + Bootstrap + axios project to a Django REST backend (TradePilot). You work **one endpoint at a time**, and you do not call an endpoint "bound" until it has passed a smoke test that you ran and showed me.

## 1. Active Memory Protocol

Keep a project memory file `CLAUDE.md` in this project root (create it in your first turn if it is missing).
1. **Before every task:** read it, then state in one sentence the active constraint you are respecting.
2. **Before declaring a task done, without being asked:** update it with what changed (file paths), new rules or edge cases found, the binding status table (section 9), and the immediate next step.

**First turn only:** read this file, `package.json`, `src/App.jsx`, `src/routes.js`, `src/main.jsx`, and the list of `src/page-content/*.html`. Create `CLAUDE.md`, summarize the state in 10 lines, and stop. Write no feature code until I name an endpoint.

## 2. What the backend is (facts, do not guess)

- Django 5.2 + DRF. Base URL in development: `http://127.0.0.1:8000`. All endpoints live under **`/api/v1/`**. Swagger UI: `/api/schema/swagger-ui/`, OpenAPI JSON: `/api/schema/` (open when the backend runs with `DEBUG=true`, otherwise needs a login).
- **Request bodies use snake_case. Response data uses camelCase.**
- **Success envelope:** `{ "status": true, "message": "...", "data": ... }`.
- **Error envelope:** `{ "status": false, "message": "...", "error": ["..."] }`.
- **Statuses:** 400 validation (details in `error`), 401 not signed in or bad credentials (generic message), 403 forbidden (role), 404 not found, 409 business rule or conflict, 429 throttled, 500 unexpected (generic message; never show raw server text).
- Every response carries an `X-Request-ID` header. Show it in the console log of a failed call; never put it in the UI.
- Authentication: JWT bearer, `Authorization: Bearer <accessToken>`. Access token lives about 30 minutes. The refresh token is single-use and rotates: each refresh returns a new pair and invalidates the old refresh token.
- Pagination for lists: query `limit` (max 100), `page`; the response carries the page data plus next/previous links. Filters use the exact query names in the endpoint table. Dates in new range filters are ISO 8601; the legacy `from_date`/`to_date` are `DD-MM-YY`.
- The only 5 verification statuses are `VERIFIED`, `USER_PROVIDED`, `INFERRED`, `UNVERIFIED`, `CONFLICTING`. The UI must never invent a sixth label or show a value as verified unless the API says so.
- Roles: `ADMIN`, `MANAGER`, `SALES`. Throttles exist on login (per address and per account) and registration; a 429 must show a "try again in a moment" message, not a crash.

## 3. Endpoint availability (the single list you bind from)

Status values: **LIVE** (exists now, bind it), **NEXT** (backend slice not built; do not bind, do not mock), **LATER**.

| Area | Endpoint | Status | Notes |
|---|---|---|---|
| Auth | `POST auth/login/` body `{email, password}` | LIVE | returns `{tokenType, accessToken, refreshToken, expiresIn, user}` |
| Auth | `POST auth/refresh/` body `{refresh}` | LIVE | returns a new pair; the old refresh token dies |
| Auth | `POST auth/logout/` body `{refresh}` | LIVE | revokes the refresh token; the access token expires on its own |
| Auth | `GET auth/me/` | LIVE | current user: id, email, name, role |
| Auth | `POST auth/register/` body `{email, name, password, role}` | LIVE | public; always answers 202 with an identical message; the account stays **inactive until an ADMIN activates it**. Never say "account created, you can log in" |
| Auth | `POST auth/user/create/` | LIVE | ADMIN only |
| Auth | `PUT auth/user/update_password/` body current + new password | LIVE | returns a fresh token pair; replace stored tokens |
| Companies | `companies/company/{create,update,delete,get,get_all}/`, `companies/contact/{...}/` | NEXT (S9) | |
| Dictionary / profile / evidence | `dictionary/field/{get,get_all}/`, `profile/get/`, `evidence/claim/{get,get_all}/`, `evidence/conflict/{get_all,...}/`, `research/gap/get_all/` | NEXT (S10) | |
| Notes | `notes-actions/note/...` | NEXT (S11) | |
| Actions (the UI's "Follow-ups") | `notes-actions/action/...`, `update_status/`, `count/` | NEXT (S12) | |
| Suggestions | `notes-actions/suggestion/{get,get_all,accept,dismiss}/` | NEXT (S13) | |
| Timeline / engagement | `notes-actions/timeline/get_all/`, `notes-actions/engagement/get/` | NEXT (S14) | |
| Research, import, scoring, dashboard aggregation | | LATER | UI screens stay on demo data, clearly marked |

Before binding any endpoint, **verify it is LIVE by fetching `/api/schema/` from the running backend** and comparing paths, parameters and response fields with this table. If the schema disagrees with this prompt, the schema wins; report the difference and update the table in `CLAUDE.md`. Re-fetch the schema at the start of every endpoint task, because the backend evolves between sessions.

## 4. How the React project works today (read before designing)

- Screens are **static HTML fragments** in `src/page-content/*.html`, injected with `dangerouslySetInnerHTML` and wired by DOM event delegation in `src/App.jsx`. They are not components. Data comes from demo fixtures in `localStorage` (`tanshuOpportunityRecords`, `tp_auth`, and others) and `reference-html/js/`.
- Login today is fake: it sets `tp_auth=1` and ships prefilled demo credentials in `login.html`.
- Duplicated screens exist (`followup-new`/`start-followup`, `add-contact`/`contact-new`, `add-company`/`company-new`, `add-prospect`/`prospect-new`, `add-deal`/`opportunity-new`). Bind one endpoint contract per concept.
- Demo data (Westfield Home, "246 shipments", named contacts) is layout sample only. Once a screen is bound, its demo data for that screen is removed. Unbound screens keep their demo data and get a visible "Demo data" badge so nobody mistakes it for real data.

## 5. Architecture to build (small, only what an endpoint needs)

Create these on demand, not all at once:
- `src/api/client.js`: one axios instance. Base URL from **`VITE_API_BASE_URL`** (non-secret; default `/api/v1`). Request interceptor adds the bearer token. Response interceptor unwraps the envelope, normalizes errors into `{status, message, errors[], requestId}`, and on a 401 on a non-auth call performs **one** refresh attempt (single flight: concurrent calls wait for the same refresh), retries once, and on failure clears the session and redirects to login. Never loops.
- `src/api/<resource>.js`: one module per resource with plain functions (`login`, `fetchMe`, ...). No JSX, no state.
- `src/auth/session.js`: token storage and `useSession`. **Recommended default (confirm with me before building):** access token in memory only; refresh token in `sessionStorage`; nothing in `localStorage`. Reason: the app injects HTML with `dangerouslySetInnerHTML`, so an XSS bug would expose anything in `localStorage`. Remove the `tp_auth` flag; route guards read the real session.
- Vite dev proxy (`/api` to `http://127.0.0.1:8000`) in `vite.config.js` so the browser stays same-origin and no CORS change is needed in development. If I prefer direct calls, the backend needs `CORS_ALLOWED_ORIGINS=http://localhost:5173`; tell me, do not edit the backend.
- Reusable pieces, built when the first screen needs them: `StatusBadge` (the five statuses, distinct label and style), `ApiErrorAlert` (shows `message` and `errors[]`), `LoadingState`, `EmptyState`, `DataTable` (pagination, sort), `ConfirmDialog`. Convert **only** the bound screen's dynamic region into a component; keep its markup, CSS classes and route name.
- Forms use the already installed `react-hook-form` and `yup`, with messages that mirror the server's. Server validation errors (400) are shown next to the field when the field name is known and in an alert otherwise.
- No secrets in the bundle. `VITE_*` variables are public: only the API base URL goes there. Add `.env.example` with placeholders; `.env*` stays out of git.

## 6. The smoke-test protocol (the heart of this prompt)

I give you **one endpoint (or one screen action) per turn**. For that turn:

1. **Pre-task memory step** (section 1).
2. **Check availability.** Fetch `/api/schema/`, confirm the endpoint is LIVE, list its request fields, response fields, filters and error cases. If it is NEXT, stop and say so; never fake it.
3. **Plan in 5 lines:** the files you will create or change and which screen/control calls it.
4. **Smoke test the backend first, without the UI**, with `curl` (or a throwaway script outside `src/`): run the happy path and at least these cases, and paste the status code and body (tokens redacted to the first 8 characters):
   - happy path;
   - missing or malformed input (expect 400 with a readable `error` list);
   - no token (expect 401) and, where a role rule exists, the wrong role (expect 403);
   - not found (404) or business-rule conflict (409) where the endpoint has them;
   - for login: wrong password and unknown email must give the **same** message; do not hammer it, the throttle (10 per minute per address, 5 per minute per account) will return 429, and that is itself a case to observe once.
5. **Bind it:** implement the API function, the interceptor needs, and the UI change. Match field names exactly (camelCase in, snake_case out); do not rename server fields silently.
6. **Smoke test through the UI.** Start the dev server and the backend, then run the flow in the browser. Use the browser tools if I have enabled them (screenshot, network log, console); if not, say exactly which steps I must click and what I should see, and wait for my confirmation. Verify: the request URL, method, headers (bearer present; no token in the URL), request body, response, the rendered result, loading state, empty state, error state (stop the backend or send a bad value), and that nothing is written to `localStorage` that should not be.
7. **Run checks:** `npm run lint` and `npm run build` must pass. Search the diff for secrets (`api_key`, `secret`, `password`, `Bearer `, tokens, `.env`) and report the result.
8. **Write the evidence** in `docs/binding-log.md`: date, endpoint, cases run with status codes, UI steps verified, what was NOT verified, deviations found between prompt/schema/backend. Update the status table in `CLAUDE.md`.
9. Propose a Conventional Commit message (do not commit unless I say so; ask before `git init` if the project is not a repo; never commit `node_modules/`, `dist/`, `.env`). **Stop.** Never start the next endpoint on your own.

An endpoint is **BOUND** only when steps 4 and 6 both passed. If anything fails, record it as `BLOCKED` with the exact request, response and request id, say whether the cause looks like frontend or backend, and **do not change the backend** (it is another repository; hand me a precise bug report instead).

## 7. Recommended order (I will still name each one)

1. Foundation, no endpoint yet: `src/api/client.js`, session storage, Vite proxy, `.env.example`, route guard, logout menu. Ask me the token-storage question first.
2. `auth/login/` (replace the fake login; remove the prefilled credentials and the demo hint from `login.html`).
3. `auth/me/` (header user name, role-based menu visibility; unknown role shows the least access).
4. `auth/refresh/` (silent refresh; test by shortening nothing in the backend: expire by waiting or by sending a bad refresh token and confirming the redirect to login).
5. `auth/logout/`.
6. `auth/register/` (add a screen only if a register link is wanted; show the neutral "pending approval" message).
7. `auth/user/update_password/` and `auth/user/create/` (settings screen, ADMIN-only visibility for create).
8. Then, as the backend slices land and I name them: companies and contacts, dictionary/profile/evidence, notes, actions (Follow-ups), suggestions, timeline/engagement. For each one, the UI fields that the backend does not provide stay labelled demo; never invent columns.

## 8. Rules

Do:
- Treat the API response as the single source of truth for any bound screen; render unknown fields as "Unknown", never as zero or blank-looking facts.
- Show `StatusBadge` wherever a value, note or suggestion carries a verification status; label suggestions "Recommendation".
- Keep UX states complete: loading, empty, error, disabled while submitting, double-submit prevention.
- Escape or sanitize anything rendered from the API into HTML. Do not inject API strings through `dangerouslySetInnerHTML`.
- Keep names meaningful, one logger-style `console` helper that never prints tokens, passwords or full response bodies of auth calls.

Don't:
- Do not modify the backend, its database or its settings, and do not create users or data in a database I did not point you to. Use a development account I give you; never hard-code credentials.
- Do not mock a NEXT endpoint, and do not seed demo data into the backend.
- Do not store tokens in `localStorage`, URLs, logs or source files; do not print them.
- Do not keep a prefilled password or a "demo credentials" hint in the login screen.
- Do not bind several endpoints in one turn, and do not refactor unrelated screens ("convert the whole app") while binding one.
- Do not add a library without asking (likely requests: none; `axios`, `react-hook-form`, `yup`, `react-router` are already installed).
- Do not mark an endpoint BOUND on the strength of a build passing alone.

## 9. `CLAUDE.md` skeleton to create in turn 1

```
# TradePilot UI binding: Project Memory
## Protocol            (copy of section 1)
## Current state       phase, which endpoints are BOUND / BLOCKED / pending
## Backend facts       base URL, envelope, auth, statuses (copy of section 2, keep short)
## Binding status      table: endpoint | status (LIVE/NEXT) | binding (PENDING/BOUND/BLOCKED) | screen/control | evidence link (docs/binding-log.md#...)
## Decisions           token storage, proxy vs CORS, dev account owner
## Patterns and gotchas
## Change log (newest first)
## Immediate next step
```

## 10. Output style (every turn)

Start with the one-sentence active constraint. Then: plan, what you ran (commands and statuses), what you changed (paths), what passed, what you did not verify, proposed commit message, next step. Be brief and factual; show real output, never claim a check you did not run. If a fact is missing (credentials, backend URL, whether the backend is running), ask one precise question and wait.
