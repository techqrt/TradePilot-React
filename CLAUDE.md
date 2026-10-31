# TradePilot UI binding: Project Memory

Source of truth for the full rules: `MASTER_PROMPT_frontend_binding.md` (same directory).

## Protocol
1. **Before every task:** read this file, then state in one sentence the active constraint being respected.
2. **Before declaring a task done, without being asked:** update this file with what changed (file paths), new rules or edge cases found, the binding status table, and the immediate next step.
3. One endpoint (or one screen action) per turn. Never start the next one unasked.
4. An endpoint is BOUND only after a curl smoke test (backend alone) AND a UI smoke test both passed. A passing build is not evidence.
5. Never modify the backend. Never mock a NEXT endpoint. Never store tokens in `localStorage`, URLs, logs or source.

## Current state
- Phase: **8 done: ALL seven auth endpoints BOUND (2026-10-31).** Next area: companies/contacts (S9).
- BOUND: `auth/login/`, `auth/me/`, `auth/refresh/`, `auth/logout/`, `auth/user/update_password/`, `auth/user/create/`, `auth/register/`. BLOCKED: none. **The backend schema also lists `companies/company/*` and `companies/contact/*` (S9 landed): nothing verified or bound there yet.**
- **Uncommitted at the end of turn 8:** the request-access screen (register).
- **REGISTRATION BUDGET:** the server allows 5 registrations an HOUR per address; tests and manual tests share it. Turn 8 spent 4 (about 11:50 UTC 2026-10-31). Do not run register tests again without the owner's go-ahead.
- **LEFTOVER TEST USERS in the dev DB (owner must delete; no delete endpoint exists):** #4 `jordan.rivera@example.com` (created by MY MISTAKE in a "safe" script; random password), `smoke-1793430809941@example.com` (MANAGER, authorized; random password), `smoke-reg-1793431273@example.com` (inactive, from the register test). If a future run creates more, list them here.
- Dev logins for ADMIN, MANAGER, SALES are given by the owner in chat (they changed on 2026-10-31 when the DB was rebuilt). Not stored in the repo; pass through env vars. Ask again if they are not in the chat.
- Backend reachable at `http://127.0.0.1:8000` (swagger-ui and `/api/schema/` both answered HTTP 200 on 2026-10-30).
- Project is **not a git repository** (ask before `git init`). `.gitignore` and `.env.example` now exist; no real `.env` exists.
- Dev logins (ADMIN, MANAGER, SALES) were given by the owner in chat on 2026-10-30. They are deliberately NOT stored in this repo. For smoke scripts pass them via env vars (`TP_ADMIN_EMAIL`/`TP_ADMIN_PASSWORD` etc.) at run time; ask the owner again if the chat history is gone.

## Backend facts
- Django 5.2 + DRF. Dev base URL `http://127.0.0.1:8000`, all endpoints under `/api/v1/`. Swagger `/api/schema/swagger-ui/`, OpenAPI `/api/schema/`.
- Request bodies snake_case; response data camelCase.
- Success: `{status:true, message, data}`. Error: `{status:false, message, error:[...]}`.
- Codes: 400 validation (see `error`), 401 bad/missing creds (generic), 403 role, 404, 409 conflict, 429 throttled ("try again in a moment"), 500 generic (never show raw text).
- `X-Request-ID` on every response: log it on failures, never show in UI.
- JWT bearer. Access ~30 min. Refresh token is single-use and rotates (new pair each refresh, old dies).
- Pagination: `limit` (max 100), `page`. Legacy dates `DD-MM-YY`, new range filters ISO 8601.
- Only 5 verification statuses: VERIFIED, USER_PROVIDED, INFERRED, UNVERIFIED, CONFLICTING. No sixth label.
- Roles: ADMIN, MANAGER, SALES. Login throttled 10/min per address, 5/min per account.

## Binding status
Availability comes from the prompt; **re-verify against `/api/schema/` at the start of every endpoint task** (schema wins).

| Endpoint | Status | Binding | Screen / control | Evidence |
|---|---|---|---|---|
| POST auth/login/ | LIVE | **BOUND** (curl 1-7 + UI 21/21, 2026-10-31) | `#loginFormRoot` in `login.html`, `src/components/LoginForm.jsx` | docs/binding-log.md#2026-10-31-post-authlogin--status-bound-re-run-after-the-database-was-restored |
| GET auth/me/ | LIVE | **BOUND** (curl 1-8 + UI 17/17, 2026-10-31) | header `UserChip` (`#headerUserRoot` in `shell.js`), sidebar visibility in `AppShell` | docs/binding-log.md#2026-10-31-get-authme--status-bound |
| POST auth/refresh/ | LIVE | **BOUND** (curl 1-10 + UI 20/20, 2026-10-31) | axios interceptor in `src/api/client.js`, `restoreSession` in `src/auth/restore.js` | docs/binding-log.md#2026-10-31-post-authrefresh--status-bound |
| POST auth/logout/ | LIVE | **BOUND** (curl 1-14 + UI 15/15, 2026-10-31) | sidebar Sign out link (`login.html` href) -> `signOut()` in `src/auth/signOut.js` | docs/binding-log.md#2026-10-31-post-authlogout--status-bound |
| POST auth/register/ | LIVE | **BOUND** (curl 3 requests + UI 19/19, 2026-10-31) | public `/register` ("Request access", `src/components/RegisterForm.jsx`), link on the login card | docs/binding-log.md#2026-10-31-post-authregister--status-bound |
| PUT auth/user/update_password/ | LIVE | **BOUND** (curl 1-15 + UI 21/21, 2026-10-31) | Settings > "Change password" card (`#changePasswordRoot`, `src/components/ChangePasswordCard.jsx`) | docs/binding-log.md#2026-10-31-put-authuserupdate_password--status-bound |
| POST auth/user/create/ | LIVE (ADMIN) | **BOUND** (curl 17 cases + UI 21/21, 2026-10-31) | Settings > "Create user" card (`#createUserRoot`, `src/components/CreateUserCard.jsx`), ADMIN only | docs/binding-log.md#2026-10-31-post-authusercreate--status-bound-with-an-incident-see-below |
| companies/company/{create,get,get_all,update,delete}/, companies/contact/{create,get,get_all,update,delete}/ | **LIVE in the schema (found 2026-10-31), not yet verified or bound** | PENDING | companies, company, contacts, contact-detail, add/new screens | |
| dictionary/profile/evidence/research gap | NEXT (S10) | n/a | schema, company profile, evidence-review | |
| notes-actions/note/* | NEXT (S11) | n/a | | |
| notes-actions/action/* (Follow-ups) | NEXT (S12) | n/a | followups, followup-new, start-followup | |
| notes-actions/suggestion/* | NEXT (S13) | n/a | | |
| timeline / engagement | NEXT (S14) | n/a | | |
| research, import, scoring, dashboard aggregation | LATER | n/a | stay on demo data, badge "Demo data" | |

## Decisions
- Token storage: **DECIDED.** Access token in memory only; refresh token in `sessionStorage` key `tp_refresh`; nothing in `localStorage`. Consequence: a reload loses the access token and the app silently exchanges the refresh token (`restoreSession`).
- Proxy vs CORS: **DECIDED.** Vite dev proxy `/api` -> `DEV_API_PROXY_TARGET` (default `http://127.0.0.1:8000`); browser base URL `VITE_API_BASE_URL` (default `/api/v1`). No backend CORS change needed in dev.
- Dev accounts: **PROVIDED** by owner (3 roles), kept out of the repo (see Current state). Never hard-code.
- Package manager: npm (`package-lock.json` present).

## Patterns and gotchas (observed in the code, 2026-10-30)
- Stack: React 18.3, Vite 5, react-router-dom 6, Bootstrap 5, axios 1.13, react-hook-form 7, yup 1.4, `@hookform/resolvers`. Also installed: `axios-mock-adapter` (do not use to fake NEXT endpoints), `playwright` (usable for browser smoke tests).
- Screens are 38 static HTML fragments in `src/page-content/*.html`, imported `?raw` by `src/pageMarkup.js`, injected via `dangerouslySetInnerHTML` (`PageView`, `LoginPage`, shell in `src/shell.js`). Interaction is DOM event delegation inside `AppShell` in `src/App.jsx`. They are not React components.
- `src/routes.js` is a generated flat list of 38 `{path,name,title}`; `App.jsx` maps each to `/${name}`. `*` and `/` redirect to `/dashboard`.
- **There is no route guard.** `tp_auth` is only written (`App.jsx:20`) and removed (`App.jsx:62`, `reference-html/js/common.js`); nothing in `src/` redirects an unauthenticated user. Every route is open today.
- **Login is fake.** `LoginPage` submit handler sets `tp_auth=1` and navigates to `/dashboard`. `login.html` ships prefilled `admin@tradepilot.local` / `admin123` plus a "Demo:" hint. Both must go when `auth/login/` is bound.
- Logout today = clicking any `a[href="login.html"]`, which removes `tp_auth` (`App.jsx:62`).
- `App.jsx` also holds hard-coded demo data (`schemaGroups`, `buildCompanyProfile` with "Westfield Home", "246 shipments", `initScoringQueue` generating 250 fake records into `localStorage.tanshuOpportunityRecords`). These write API-unrelated data to `localStorage`; leave until their slice is bound, mark as Demo data.
- Other `localStorage` keys in use: `tp_color`, `tp_scale`, `tanshuOpportunityRecords`, `tp_auth`.
- API strings must never be injected via `dangerouslySetInnerHTML`; the existing template-string renderers (`buildSchema`, `initScoringQueue`) interpolate unescaped. Do not reuse that pattern for API data.
- Duplicated screens: followup-new/start-followup, add-contact/contact-new, add-company/company-new, add-prospect/prospect-new, add-deal/opportunity-new. Bind one contract per concept.
- `vite.config.js` has only the react plugin: no proxy yet. No `.env.example`, no `docs/` directory yet.
- Scripts: `npm run dev | build | lint | preview`. Baseline lint had 14 errors, all in legacy `reference-html/`; that folder is now in the eslint `ignores`. Lint and build both pass (2026-10-30).
- **Refresh rules (verified):** refresh is single-use and rotating; reusing an old refresh token gives 401 but does NOT revoke the newer one; old access tokens stay valid until expiry (stateless). The client ends the session ONLY when the server rejects the token (`isTokenRejection`: 400/401/403). Timeouts, network errors and 5xx keep the session (`suspendSession()` on boot keeps the refresh token so a reload retries). A 401 from a call sent with an already-replaced access token is retried with the fresh token, with no second refresh.
- **Dev servers:** the owner may already have `npm run dev` on 5173. Do not kill it. For smoke runs start your own on another port (`npm run dev -- --port 5174 --strictPort`) and pass `BASE_URL=http://localhost:5174` to the scripts; stop it with `pkill -f "vite --port 5174"`. Editing client code under a shared hot-reloading server breaks dynamic `import('/src/…')` in tests.
- **API client rules** (`src/api/client.js`): use `api.get/post/...` from there. Success resolves to `{data, message, ...rest}` (envelope unwrapped, `status` dropped). Failure always rejects `ApiError {status, message, errors[], fieldErrors{}, requestId, method, url}`. Pass `{ skipAuth: true }` as axios config on login, refresh and register (no bearer, no refresh-and-retry). 401 on other calls: one single-flight `auth/refresh/`, one retry, else `clearSession()`. 5xx and 429 show fixed generic messages, never server text.
- **Session** (`src/auth/session.js`): `setTokens({accessToken, refreshToken})`, `setUser(user)`, `clearSession()`, `getAccessToken()`, `useSession()` returns `{status: 'restoring'|'authenticated'|'anonymous', user}`. Guard is `src/auth/RequireAuth.jsx`, applied in `RoutedPage` in `App.jsx`; `/login` is public and redirects away when authenticated.
- **Backend error shapes (observed):** 400 `error` = `[ {field: [msgs]} ]` (a list holding one field map); `splitErrorDetail` in `client.js` turns it into `ApiError.fieldErrors`. 401 `error` = `["Invalid credentials"]`, `message` = "Authentication Error". 429 has a `Retry-After` header. A backend 500 currently leaks raw exception text in `error`; the UI never shows it (verified).
- **Login throttle counts every POST** (400s included) per address: ~5 calls/min in practice. Leave 60+ s between smoke runs (`START_DELAY_MS=65000`). Probe the throttle with a throwaway email, never a real account.
- **Form pattern for static screens:** put `<div id="...Root">` in the HTML fragment, render the React form with `createPortal` into it from the page component (see `LoginPage`). Server field errors go to `setError`, anything else to `ApiErrorAlert`. 401 on login shows one fixed text ("Invalid email or password.").
- **Before any UI smoke run:** check `ps aux | grep vite` and the Vite log. A stale server on 5173 makes a new `npm run dev --strictPort` fail silently and tests then hit old, hot-reloaded modules (`?t=` URLs break dynamic `import('/src/…')`). Stop with `pkill -f "node_modules/.bin/vite"`.
- A 401 for a bad token has `error: [{detail, code, messages}]`; `splitErrorDetail` keeps only `detail` as a string.
- Smoke scripts live in `docs/smoke/` (`login-curl.sh`, `login-ui-smoke.cjs`, `foundation-smoke.cjs`); credentials only via env vars. Playwright race to avoid: wait ~500 ms after navigation before reading the captured response list.
- Logging: use `src/api/logger.js` only (prints status, message, requestId, method, url; nothing else).
- **Register:** public, always 202 with an identical body for new and existing emails (byte-identical, verified); an existing account is never changed (verified by sign-in attempts); the requested role grants nothing (an account that asked for ADMIN got 401 on sign-in). The UI never says an account was created. `role` is not sent (server default SALES). Limit 5/hour per address (429), so the form says "try again later", not "in a moment". Registered accounts cannot be activated through the API yet (no activation endpoint in the schema).
- **Public screens** (`login`, `register`) share `PublicPage` in `src/App.jsx`: static card markup + a React form portaled into `#<name>FormRoot`, redirect when signed in, restore a surviving session. Add new public screens the same way (markup file, `pageMarkup.js`, `routes.js`, one `RoutedPage` line).
- **Create user:** ADMIN only (403 for MANAGER and SALES, role is checked before validation). The new account is ACTIVE and can sign in at once. 409 `A user with this email already exists` for a duplicate. Role is case-sensitive (`ADMIN|MANAGER|SALES`). The password-strength messages come from the view and only appear when the serializer part (role, email, name) is valid. A password equal to the email's local part is ACCEPTED. There is no delete endpoint: every real creation leaves a user behind. **NEVER run `usercreate-curl.sh` with `ALLOW_CREATE=yes` or `usercreate-ui-smoke.cjs` with `ALLOW_CREATE=yes` without the owner's explicit go-ahead.**
- **Test-safety rule learned the hard way:** never assume the server will reject a request. To guarantee nothing is created, make a field invalid in a way the serializer rejects (e.g. role `BOSS`) AND remember that this hides view-level rules. A "safe" script created a real user once.
- **Change password:** `changePassword()` returns a TokenPair that MUST be stored with `setTokens`. The backend kills EVERY old access and refresh token on success (even this session's old access token) and answers a wrong current password with a 400 on `current_password` (never 401). Throttle about 5 authenticated calls/min per user (400s count). Smoke tests change the MANAGER password and restore it: never run `password-*` scripts against ADMIN or an account whose password the owner cannot recover, and check that `$TP_SCRATCH/manager-temp-password` is gone afterwards (if it exists, the account still holds that password).
- **Mounting React into static screens:** `pagePanels` in `src/App.jsx` maps a page name to `{rootId, Component}`; `PageView` portals the component into the placeholder element of the fragment (login uses its own portal in `LoginPage`). Eslint here does not count JSX use of destructured names, so render with `createElement`.
- **Sign out** = any `a[href="login.html"]` click, handled in `App.jsx` AppShell, calls `signOut()` (`src/auth/signOut.js`): revoke on the server, ALWAYS clear locally, 4 s deadline, single flight. `auth/logout/` needs a bearer. On a 401 it refreshes once and revokes the NEW refresh token (never use the interceptor retry for logout: it would revoke the token the refresh just retired). Logout is not idempotent (second call 401); another user's refresh token gives 403. A refresh result that arrives after sign-out is dropped (`refreshAccessToken` checks `getRefreshToken() !== refresh`). If the logout call fails, the refresh token stays valid on the server until it expires (accepted, no retry queue).
- Header user is now live (`UserChip`). Still demo: sidebar workspace badge "AS", sidebar counts (128, 12), the dashboard greeting "Good morning, Aakash" and "Aakash" owner columns in companies, followups, company-new, followup-new, add-deal, opportunity-new. The "Demo data" badge for unbound screens is not built yet.
- **Current user flow:** login puts `user` in the session (`setUser`, not yet confirmed); `UserChip` calls `loadCurrentUser()` (single-flight `auth/me/`) whenever `userLoaded` is false and `setCurrentUser` marks it confirmed. After a reload the user is null until `/me` answers (chip "Loading…", menu at least access). A failed `/me` shows "Profile unavailable".
- **Permissions** live in `src/auth/permissions.js` (`roleLabel`, `canSeePage`). Known roles (ADMIN, MANAGER, SALES) see every page for now; an unknown or missing role sees only Overview (`dashboard`) + Sign out. Cosmetic only: routes are not blocked, the backend's 403 is the real control.
- Schema deviations found: `User` has `userId` (not `id`), plus `isActive`, `lastLogin`, `createdAt`, `updatedAt`. 401 `message` is the generic "Authentication Error"; details are in `error[]`.
- Smoke-test tooling: Playwright works (browsers installed). Keep throwaway scripts in the scratchpad, import via `createRequire('<project>/package.json')`. Filter API calls by `/api/v1/` (a bare `/api/` also matches `/src/api/*.js` in dev).

## Change log (newest first)
- 2026-10-31: **auth/register/ BOUND.** New public `/register` screen: `src/components/RegisterForm.jsx`, `src/page-content/register.html`, `docs/smoke/register-curl.sh`, `docs/smoke/register-ui-smoke.cjs`. Changed `src/api/auth.js` (`register`), `src/pageMarkup.js`, `src/routes.js`, `src/App.jsx` (`PublicPage`), `src/components/LoginForm.jsx` (link).
- 2026-10-31: **auth/user/create/ BOUND** (with an incident: a "safe" script created user #4, now neutralized). New `src/components/CreateUserCard.jsx`, `docs/smoke/usercreate-curl.sh`, `docs/smoke/usercreate-ui-smoke.cjs`. Changed `src/api/auth.js` (`createUser`), `src/auth/permissions.js`, `src/page-content/settings.html` (`#createUserRoot`), `src/App.jsx`.
- 2026-10-31: **auth/user/update_password/ BOUND.** New `src/components/ChangePasswordCard.jsx`, `docs/smoke/password-curl.sh`, `docs/smoke/password-ui-smoke.cjs`. Changed `src/api/auth.js` (`changePassword`), `src/page-content/settings.html` (`#changePasswordRoot`), `src/App.jsx` (`pagePanels`, `PageView` portals).
- 2026-10-31: **auth/logout/ BOUND.** New `src/auth/signOut.js`, `docs/smoke/logout-curl.sh`, `docs/smoke/logout-ui-smoke.cjs`. Changed `src/api/auth.js` (`logout`), `src/api/client.js` (late refresh results dropped), `src/App.jsx` (Sign out -> `signOut()`).
- 2026-10-31: **auth/refresh/ BOUND.** Changed `src/api/client.js` (`isTokenRejection`, stale-token retry without a second refresh, keep session on transient failure), `src/auth/restore.js`, `src/auth/session.js` (`suspendSession`). New `docs/smoke/refresh-curl.sh`, `docs/smoke/refresh-ui-smoke.cjs`; smoke scripts accept `BASE_URL`.
- 2026-10-31: **auth/me/ BOUND.** New `src/auth/currentUser.js`, `src/auth/permissions.js`, `src/components/UserChip.jsx`, `docs/smoke/me-curl.sh`, `docs/smoke/me-ui-smoke.cjs`. Changed `src/api/auth.js`, `src/api/client.js`, `src/auth/session.js`, `src/shell.js`, `src/App.jsx`.
- 2026-10-31: **auth/login/ BOUND.** After the DB restore all UI checks passed. Added to `src/App.jsx` `LoginPage`: it restores a surviving refresh token (with `LoadingState`) instead of showing the form. `docs/smoke/login-ui-smoke.cjs` updated (restore check, listener-race waits).
- 2026-10-30: **auth/login/ (blocked at the end).** New `src/api/auth.js`, `src/components/{LoginForm,ApiErrorAlert}.jsx`, `docs/smoke/*`. Changed `src/api/client.js` (400 `error` parsing), `src/page-content/login.html` (prefilled credentials and Demo hint removed, form now `#loginFormRoot`), `src/App.jsx` (`LoginPage` portal + redirect to `from`), `eslint.config.js` (ignore `docs`).
- 2026-10-30: **Foundation.** Added `src/api/client.js`, `src/api/logger.js`, `src/auth/session.js`, `src/auth/restore.js`, `src/auth/RequireAuth.jsx`, `src/components/LoadingState.jsx`, `.gitignore`, `.env.example`, `docs/binding-log.md`. Changed `vite.config.js` (proxy), `eslint.config.js` (ignore `reference-html`), `src/App.jsx` (guard on `RoutedPage`, `tp_auth` removed, login submit no longer fakes a session, sign-out calls `clearSession`). Evidence: `docs/binding-log.md#2026-10-30-foundation-no-endpoint-bound`.
- 2026-10-30: created `CLAUDE.md` (turn 1). Read-only inspection otherwise; no source files changed.

## Immediate next step
All auth endpoints are bound. Next: the **companies/contacts slice (S9)** that now exists in the schema. Order: (1) re-fetch the schema and list request/response fields, filters, pagination (`limit` max 100, `page`) for `company/get_all|get|create|update|delete` and `contact/...`; (2) curl the READ endpoints first (`get_all`, `get`) with ADMIN/MANAGER/SALES tokens, including empty-result and 404 cases; (3) bind the Companies list screen (`companies.html`) read-only with loading, empty and error states, remove its demo rows, and add the "Demo data" badge to still-unbound screens; (4) only then writes (create/update/delete), ask the owner before creating test data and clean up with `company/delete/`. Use a throwaway name prefix such as `SMOKE-<timestamp>` for any test company and delete it in the same script. Open small items: ask the owner to delete the three leftover users above; the "Aakash" demo greeting/owner columns; a message on `/login` when a session was suspended because the server was down; spinner while Sign out waits on a slow server. Keep 60+ s between login smoke runs; smoke tests run on your own port (5174), never kill the owner's 5173 server.
