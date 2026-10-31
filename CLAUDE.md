# TradePilot UI binding: Project Memory

Source of truth for the full rules: `MASTER_PROMPT_frontend_binding.md` (same directory).

## Protocol
1. **Before every task:** read this file, then state in one sentence the active constraint being respected.
2. **Before declaring a task done, without being asked:** update this file with what changed (file paths), new rules or edge cases found, the binding status table, and the immediate next step.
3. One endpoint (or one screen action) per turn. Never start the next one unasked.
4. An endpoint is BOUND only after a curl smoke test (backend alone) AND a UI smoke test both passed. A passing build is not evidence.
5. Never modify the backend. Never mock a NEXT endpoint. Never store tokens in `localStorage`, URLs, logs or source.

## Current state
- Phase: **4 done: `auth/login/`, `auth/me/`, `auth/refresh/` BOUND (2026-10-31).**
- BOUND: `auth/login/`, `auth/me/`, `auth/refresh/`. BLOCKED: none. PENDING: logout, register, update_password, user/create. All other areas NEXT/LATER.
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
| POST auth/logout/ | LIVE | PENDING | sidebar/header logout link | |
| POST auth/register/ | LIVE | PENDING | new screen only if a register link is wanted | |
| PUT auth/user/update_password/ | LIVE | PENDING | `settings.html` | |
| POST auth/user/create/ | LIVE (ADMIN) | PENDING | `settings.html`, ADMIN only | |
| companies/company/*, companies/contact/* | NEXT (S9) | n/a | companies, company, contacts, contact-detail, add/new screens | |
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
- Sign out = any `a[href="login.html"]` click, handled in `App.jsx` AppShell, now calls `clearSession()` (local only until `auth/logout/` is bound).
- Header user is now live (`UserChip`). Still demo: sidebar workspace badge "AS", sidebar counts (128, 12), the dashboard greeting "Good morning, Aakash" and "Aakash" owner columns in companies, followups, company-new, followup-new, add-deal, opportunity-new. The "Demo data" badge for unbound screens is not built yet.
- **Current user flow:** login puts `user` in the session (`setUser`, not yet confirmed); `UserChip` calls `loadCurrentUser()` (single-flight `auth/me/`) whenever `userLoaded` is false and `setCurrentUser` marks it confirmed. After a reload the user is null until `/me` answers (chip "Loading…", menu at least access). A failed `/me` shows "Profile unavailable".
- **Permissions** live in `src/auth/permissions.js` (`roleLabel`, `canSeePage`). Known roles (ADMIN, MANAGER, SALES) see every page for now; an unknown or missing role sees only Overview (`dashboard`) + Sign out. Cosmetic only: routes are not blocked, the backend's 403 is the real control.
- Schema deviations found: `User` has `userId` (not `id`), plus `isActive`, `lastLogin`, `createdAt`, `updatedAt`. 401 `message` is the generic "Authentication Error"; details are in `error[]`.
- Smoke-test tooling: Playwright works (browsers installed). Keep throwaway scripts in the scratchpad, import via `createRequire('<project>/package.json')`. Filter API calls by `/api/v1/` (a bare `/api/` also matches `/src/api/*.js` in dev).

## Change log (newest first)
- 2026-10-31: **auth/refresh/ BOUND.** Changed `src/api/client.js` (`isTokenRejection`, stale-token retry without a second refresh, keep session on transient failure), `src/auth/restore.js`, `src/auth/session.js` (`suspendSession`). New `docs/smoke/refresh-curl.sh`, `docs/smoke/refresh-ui-smoke.cjs`; smoke scripts accept `BASE_URL`.
- 2026-10-31: **auth/me/ BOUND.** New `src/auth/currentUser.js`, `src/auth/permissions.js`, `src/components/UserChip.jsx`, `docs/smoke/me-curl.sh`, `docs/smoke/me-ui-smoke.cjs`. Changed `src/api/auth.js`, `src/api/client.js`, `src/auth/session.js`, `src/shell.js`, `src/App.jsx`.
- 2026-10-31: **auth/login/ BOUND.** After the DB restore all UI checks passed. Added to `src/App.jsx` `LoginPage`: it restores a surviving refresh token (with `LoadingState`) instead of showing the form. `docs/smoke/login-ui-smoke.cjs` updated (restore check, listener-race waits).
- 2026-10-30: **auth/login/ (blocked at the end).** New `src/api/auth.js`, `src/components/{LoginForm,ApiErrorAlert}.jsx`, `docs/smoke/*`. Changed `src/api/client.js` (400 `error` parsing), `src/page-content/login.html` (prefilled credentials and Demo hint removed, form now `#loginFormRoot`), `src/App.jsx` (`LoginPage` portal + redirect to `from`), `eslint.config.js` (ignore `docs`).
- 2026-10-30: **Foundation.** Added `src/api/client.js`, `src/api/logger.js`, `src/auth/session.js`, `src/auth/restore.js`, `src/auth/RequireAuth.jsx`, `src/components/LoadingState.jsx`, `.gitignore`, `.env.example`, `docs/binding-log.md`. Changed `vite.config.js` (proxy), `eslint.config.js` (ignore `reference-html`), `src/App.jsx` (guard on `RoutedPage`, `tp_auth` removed, login submit no longer fakes a session, sign-out calls `clearSession`). Evidence: `docs/binding-log.md#2026-10-30-foundation-no-endpoint-bound`.
- 2026-10-30: created `CLAUDE.md` (turn 1). Read-only inspection otherwise; no source files changed.

## Immediate next step
Owner names the next endpoint. Recommended: `auth/logout/` (call it on Sign out with the stored refresh token, then clear the session even if the call fails; verify the revoked refresh token then gives 401 on `auth/refresh/`). After that: `auth/register/` (only if a register link is wanted; neutral "pending approval" message), `update_password/` + `user/create/` (settings screen, create ADMIN-only). Open small items: "Demo data" badge for unbound screens and the "Aakash" demo greeting; a message on `/login` when a session was suspended because the server was down.
