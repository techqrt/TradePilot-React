# Binding log

Evidence for each binding step. Newest first.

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
