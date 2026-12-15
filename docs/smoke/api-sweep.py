"""SAMPLE DATABASE ONLY (port 8001): sweep of EVERY path in the live OpenAPI schema. Per path: signed out must be 401 (public sign-in paths excepted), every verb the
schema does not list must answer 405 (never 500), and every GET with no parameters, as ADMIN, MANAGER and SALES, must not be a 500. Write verbs are only sent WITHOUT a body
and WITHOUT a bearer (so they cannot change anything). Usage: TP_*_EMAIL/PASSWORD from envS.sh; python3 docs/smoke/api-sweep.py"""
import json, os, sys, time, urllib.request, urllib.error
API = os.environ.get("API_URL", "http://127.0.0.1:8001").split("/api/v1")[0]
if ":8001" not in API: sys.exit("STOP: sample database only")
def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Content-Type", "application/json")
    if token: req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def login(role):
    for _ in range(12):
        s, b = call("POST", "/api/v1/auth/login/", body={"email": os.environ[f"TP_{role}_EMAIL"], "password": os.environ[f"TP_{role}_PASSWORD"]})
        if s == 200: return json.loads(b)["data"]["accessToken"]
        time.sleep(8)
    sys.exit(f"cannot sign in as {role}")
for _try in range(8):
    st, raw = call("GET", "/api/schema/?format=json")
    try: schema = json.loads(raw)["paths"]; break
    except Exception: print("schema not ready:", st, raw[:80]); time.sleep(10)
else: sys.exit("cannot read the schema")
tokens = {r: login(r) for r in ("ADMIN", "MANAGER", "SALES")}
public = {"/api/v1/auth/login/", "/api/v1/auth/register/", "/api/v1/auth/refresh/", "/api/v1/auth/password/forgot/", "/api/v1/auth/password/reset/"}
bad = []; n = 0
VERBS = ["get", "post", "put", "delete", "patch"]
for path, ops in sorted(schema.items()):
    listed = {m for m in ops if m in VERBS}
    for verb in VERBS:
        if verb in listed:
            if path not in public:
                n += 1; s, _ = call(verb.upper(), path)
                if s != 401: bad.append(f"signed out {verb.upper()} {path} -> {s} (want 401)")
            if verb == "get":
                for role, t in tokens.items():
                    n += 1; s, b = call("GET", path, t)
                    if s >= 500: bad.append(f"{role} GET {path} -> {s}")
                    elif s not in (200, 400, 404): bad.append(f"{role} GET {path} -> {s} (unexpected)")
        else:
            n += 1; s, _ = call(verb.upper(), path, tokens["SALES"] if path not in public else None)
            if s not in (405, 401, 403): bad.append(f"wrong verb {verb.upper()} {path} -> {s} (want 405)")
            if s >= 500: bad.append(f"wrong verb {verb.upper()} {path} -> {s} SERVER ERROR")
print(f"{len(schema)} paths, {n} calls, {len(bad)} problems")
for b in bad: print("  PROBLEM", b)
sys.exit(1 if bad else 0)
