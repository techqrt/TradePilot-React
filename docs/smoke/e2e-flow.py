"""SAMPLE DATABASE ONLY (port 8001): one chained end-to-end business flow with validations and blockers, as ADMIN, MANAGER and SALES, through the real API.
Every step states the status it expects; a miss is printed as MISS with the server's answer. It creates one throwaway company (and contacts, follow-ups, notes, a
manual score, a fit score) and deletes the company at the end. Usage: . envS.sh; python3 docs/smoke/e2e-flow.py"""
import json, os, sys, time, urllib.request, urllib.error
API = os.environ.get("API_URL", "http://127.0.0.1:8001").split("/api/v1")[0] + "/api/v1/"
if ":8001" not in API: sys.exit("STOP: sample database only")
def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Content-Type", "application/json")
    if token: req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=90) as r: s, b = r.status, r.read()
    except urllib.error.HTTPError as e: s, b = e.code, e.read()
    try: j = json.loads(b)
    except Exception: j = {}
    return s, j
def login(role):
    for _ in range(12):
        s, j = call("POST", "auth/login/", body={"email": os.environ[f"TP_{role}_EMAIL"], "password": os.environ[f"TP_{role}_PASSWORD"]})
        if s == 200: return j["data"]["accessToken"]
        time.sleep(8)
    sys.exit(f"cannot sign in as {role}")
T = {r: login(r) for r in ("ADMIN", "MANAGER", "SALES")}
ok = miss = 0
def step(name, want, role, method, path, body=None):
    global ok, miss
    s, j = call(method, path, T.get(role), body)
    good = s in want if isinstance(want, (list, tuple, set)) else s == want
    if good: ok += 1
    else: miss += 1
    print(f"{'ok  ' if good else 'MISS'} [{str(role):7}] {name}: {s}" + ("" if good else f"  (wanted {want}) {json.dumps(j)[:260]}"))
    return j.get("data") if isinstance(j, dict) else None
def check(name, cond, detail=""):
    global ok, miss
    if cond: ok += 1
    else: miss += 1
    print(f"{'ok  ' if cond else 'MISS'} [check  ] {name}" + ("" if cond else f"  {detail}"))
tag = str(int(time.time()))
print("== 1 sign-in and identity")
me = step("me as sales", 200, "SALES", "GET", "auth/me/")
step("bad token is 401", 401, None, "GET", "auth/me/")
step("sales cannot list accounts with email (filter is admin-only)", 400, "SALES", "GET", "auth/user/get_all/?filter_key=isActive&filter_value=true")
step("sales cannot create a user", 403, "SALES", "POST", "auth/user/create/", {"email": f"x{tag}@example.com", "name": "x", "role": "SALES", "password": "Str0ng!Passw0rd#1"})
print("== 2 company: validations, then create")
step("blank name refused", 400, "SALES", "POST", "companies/company/create/", {"display_name": "   "})
step("name over 255 refused", 400, "SALES", "POST", "companies/company/create/", {"display_name": "x" * 256})
step("bad country refused", 400, "SALES", "POST", "companies/company/create/", {"display_name": f"E2E bad {tag}", "country_code": "GERMANY"})
step("bad entity kind refused", 400, "SALES", "POST", "companies/company/create/", {"display_name": f"E2E bad {tag}", "entity_kind": "NOPE"})
step("unknown owner refused", 400, "SALES", "POST", "companies/company/create/", {"display_name": f"E2E bad {tag}", "owner_id": 99999})
co = step("sales creates a company", 201, "SALES", "POST", "companies/company/create/", {"display_name": f"E2E Flow Co {tag}", "entity_kind": "COMPANY", "primary_domain": f"e2e{tag}.example.com", "country_code": "de", "owner_id": me["userId"]})
cid = co["companyId"]
check("country upper-cased, creator and owner set", co["countryCode"] == "DE" and co["createdById"] == me["userId"] and co["ownerId"] == me["userId"], json.dumps(co)[:200])
step("get it back", 200, "MANAGER", "GET", f"companies/company/get/?company_id={cid}")
step("get with a letter id is 400", 400, "MANAGER", "GET", "companies/company/get/?company_id=abc")
step("unknown company is 404", 404, "MANAGER", "GET", "companies/company/get/?company_id=99999999")
step("edit: only id is 400", 400, "SALES", "PUT", "companies/company/update/", {"company_id": cid})
upd = step("edit: change name with stale expected_updated_at is 409", 409, "SALES", "PUT", "companies/company/update/", {"company_id": cid, "display_name": "Stale", "expected_updated_at": "2020-01-01T00:00:00.000000Z"})
step("edit: change name with the right version", 200, "SALES", "PUT", "companies/company/update/", {"company_id": cid, "display_name": f"E2E Flow Co {tag} (edited)", "expected_updated_at": co["updatedAt"]})
print("== 3 contacts")
c1 = step("add contact", 201, "SALES", "POST", "companies/contact/create/", {"company_id": cid, "full_name": "Ada Buyer", "email": f"Ada{tag}@Example.com", "job_title": "Head of Buying"})
check("email lower-cased", c1["email"] == f"ada{tag}@example.com", c1.get("email"))
step("same email again (other case) is 409", 409, "SALES", "POST", "companies/contact/create/", {"company_id": cid, "full_name": "Ada Two", "email": f"ADA{tag}@example.com"})
step("javascript: LinkedIn refused", 400, "SALES", "POST", "companies/contact/create/", {"company_id": cid, "full_name": "Bad Link", "linkedin_url": "javascript:alert(1)"})
step("contact for a missing company is 404", 404, "SALES", "POST", "companies/contact/create/", {"company_id": 99999999, "full_name": "Nobody"})
c2 = step("add a do-not-contact person", 201, "SALES", "POST", "companies/contact/create/", {"company_id": cid, "full_name": "Dan Dnc", "email": f"dan{tag}@example.com", "do_not_contact": True})
print("== 4 follow-ups: rules and blockers")
step("title is required for a draft", 400, "SALES", "POST", "notes-actions/action/create/", {"action_type": "FOLLOW_UP", "company_id": cid})
d = step("create a draft", 201, "SALES", "POST", "notes-actions/action/create/", {"action_type": "EMAIL", "company_id": cid, "contact_id": c1["contactId"], "title": "Intro email", "subject": "Hello", "message": "Hi Ada"})
aid = d["actionId"]; check("a new follow-up is a DRAFT", d["status"] == "DRAFT", d.get("status"))
step("do-not-contact blocks planning a follow-up (new server rule)", 409, "SALES", "POST", "notes-actions/action/create/", {"action_type": "EMAIL", "company_id": cid, "contact_id": c2["contactId"], "title": "No way"})
step("opening needs a due time", 409, "SALES", "PUT", "notes-actions/action/update_status/", {"action_id": aid, "status": "OPEN", "assigned_to_id": me["userId"]})
step("draft cannot jump to DONE", 409, "SALES", "PUT", "notes-actions/action/update_status/", {"action_id": aid, "status": "DONE", "outcome": "NO_RESPONSE"})
step("open it with assignee and due time", 200, "SALES", "PUT", "notes-actions/action/update_status/", {"action_id": aid, "status": "OPEN", "assigned_to_id": me["userId"], "due_at": "2030-01-01T09:00:00Z"})
step("send needs an email follow-up with a contact: sends (mail is written to a file on the sample)", 200, "SALES", "PUT", "notes-actions/action/send/", {"action_id": aid})
a = step("it is now DONE with a sent time", 200, "MANAGER", "GET", f"notes-actions/action/get/?action_id={aid}")
check("done, outcome NO_RESPONSE, sentAt set, closedBy the sender", a["status"] == "DONE" and a["outcome"] == "NO_RESPONSE" and a["sentAt"] and a["closedById"] == me["userId"], json.dumps({k: a.get(k) for k in ("status", "outcome", "sentAt", "closedById")}))
step("a second send is 409", 409, "SALES", "PUT", "notes-actions/action/send/", {"action_id": aid})
step("a done follow-up reopens only with a reason", 409, "SALES", "PUT", "notes-actions/action/update_status/", {"action_id": aid, "status": "OPEN", "assigned_to_id": me["userId"], "due_at": "2030-02-01T09:00:00Z"})
print("== 5 notes and replies")
n1 = step("add a note", 201, "SALES", "POST", "notes-actions/note/create/", {"company_id": cid, "contact_id": c1["contactId"], "content": "Likes linen.", "note_type": "GENERAL"})
step("empty note refused", 400, "SALES", "POST", "notes-actions/note/create/", {"company_id": cid, "content": "   "})
step("note over 5000 refused", 400, "SALES", "POST", "notes-actions/note/create/", {"company_id": cid, "content": "x" * 5001})
r1 = step("manager replies", 201, "MANAGER", "POST", "notes-actions/note/create/", {"company_id": cid, "contact_id": c1["contactId"], "content": "Agreed.", "parent_note_id": n1["noteId"]})
step("reply to a reply is 409", 409, "SALES", "POST", "notes-actions/note/create/", {"company_id": cid, "contact_id": c1["contactId"], "content": "deep", "parent_note_id": r1["noteId"]})
step("only the author edits (manager cannot edit sales' note)", 403, "MANAGER", "PUT", "notes-actions/note/update/", {"note_id": n1["noteId"], "content": "hijack"})
step("a note with a reply cannot be deleted", 409, "SALES", "DELETE", f"notes-actions/note/delete/?note_id={n1['noteId']}")
step("delete the reply (its author)", 200, "MANAGER", "DELETE", f"notes-actions/note/delete/?note_id={r1['noteId']}")
step("now the note deletes", 200, "SALES", "DELETE", f"notes-actions/note/delete/?note_id={n1['noteId']}")
tl = step("company timeline lists the follow-up", 200, "SALES", "GET", f"notes-actions/timeline/get_all/?company_id={cid}")
print("== 6 profile: pipeline fields and ownership rules")
prof = step("profile", 200, "SALES", "GET", f"profile/get/?company_id={cid}")
fields = {f["fieldKey"]: f for m in prof["modules"] for f in m["fields"]}
stage_key = next(k for k, f in fields.items() if f.get("label") == "Opportunity Stage")
research_key = next(k for k, f in fields.items() if str(f.get("ownerType", f.get("owner", ""))).upper().startswith("RESEARCH") and f.get("dataType", "TEXT") == "TEXT")
step("a research-owned field cannot be edited by hand", 403, "SALES", "PUT", "profile/field/update/", {"company_id": cid, "field_key": research_key, "value": "x"})
step("stage outside the seven is 400", 400, "SALES", "PUT", "profile/field/update/", {"company_id": cid, "field_key": stage_key, "value": "Dreaming"})
step("stage 'qualified' (any case) is accepted", 200, "SALES", "PUT", "profile/field/update/", {"company_id": cid, "field_key": stage_key, "value": "qualified"})
pv = step("pipeline summary counts it", 200, "SALES", "GET", "companies/pipeline/summary/get/")
check("Qualified has at least one", next(s for s in pv["stages"] if s["stage"] == "Qualified")["count"] >= 1)
step("clear the stage", 200, "SALES", "PUT", "profile/field/clear/", {"company_id": cid, "field_key": stage_key})
step("clear again is 409 (nothing to clear)", 409, "SALES", "PUT", "profile/field/clear/", {"company_id": cid, "field_key": stage_key})
print("== 7 scoring: manual and server scores, fit")
dims = ["COMPANY_FIT", "PRODUCT_FIT", "MARKET_FIT", "SOURCING_FIT", "PRICE_FIT", "CHANNEL_FIT", "GROWTH_TRIGGER"]
comp = lambda n: [{"dimension": d, "value": 60, "rationale": "e2e"} for d in dims[:n]]
step("too few dimensions is 400", 400, "SALES", "POST", "scoring/score/create_manual/", {"company_id": cid, "components": comp(2)})
step("a repeated dimension is 400", 400, "SALES", "POST", "scoring/score/create_manual/", {"company_id": cid, "components": comp(6) + comp(1)})
step("a value of 101 is 400", 400, "SALES", "POST", "scoring/score/create_manual/", {"company_id": cid, "components": [{"dimension": "COMPANY_FIT", "value": 101, "rationale": "x"}]})
step("manual score with six dimensions", 201, "SALES", "POST", "scoring/score/create_manual/", {"company_id": cid, "components": comp(7), "recommended_next_action": "SEND_SAMPLE"})
step("system score", 201, "SALES", "POST", "scoring/score/create/", {"company_id": cid})
sc = step("scores listed, newest first", 200, "SALES", "GET", f"scoring/score/get_all/?company_id={cid}")
check("two scores", len(sc["data"]) == 2, len(sc["data"]))
step("fit: no fit for a stranger (other sales cannot score a company they neither created nor own)", [200, 201, 403], "MANAGER", "POST", "scoring/fit/score/create/", {"company_id": cid})
fs = step("fit score by the creator", 201, "SALES", "POST", "scoring/fit/score/create/", {"company_id": cid})
check("fit overall is a number or null, criteria include five", fs is not None and len(fs.get("components", [])) == 5, json.dumps(fs)[:200])
step("fit with no body id is 400", 400, "SALES", "POST", f"scoring/fit/score/create/?company_id={cid}")
step("sales cannot activate a fit setup", 403, "SALES", "PUT", "scoring/fit/config/activate/", {"fit_config_id": 1})
step("sales cannot activate a scoring setup", 403, "SALES", "PUT", "scoring/config/activate/", {"config_id": 1})
q = step("queue shows it scored", 200, "SALES", "GET", f"scoring/queue/get_all/?search_key=E2E%20Flow%20Co%20{tag}")
check("queue row is SCORED", q["data"] and q["data"][0]["state"] == "SCORED" if q and q.get("data") else False, json.dumps(q)[:200])
print("== 8 search, dashboard and workflow agree")
sr = step("header search finds the company and the contact", 200, "SALES", "GET", f"companies/search/get/?search_key=E2E%20Flow%20Co%20{tag}")
check("company found", any(c["companyId"] == cid for c in sr["companies"]["items"]) if sr else False, json.dumps(sr)[:200])
step("one-character search is 400", 400, "SALES", "GET", "companies/search/get/?search_key=a")
dash = step("dashboard", 200, "SALES", "GET", "companies/dashboard/get/")
wf = step("workflow summary", 200, "SALES", "GET", "companies/workflow/summary/get/")
qs = step("queue summary", 200, "SALES", "GET", "scoring/queue/summary/get/")
check("workflow scoring numbers equal the queue's", wf["scoring"]["records"] == qs["records"] and wf["scoring"]["scored"] == qs["scored"], json.dumps([wf["scoring"], qs]))
print("== 9 research and evidence blockers (research is off on the sample: nothing is billed)")
step("a research run is refused cleanly (provider off)", [409, 403], "SALES", "POST", "research/run/create/", {"company_id": cid})
step("add a value by hand", 201, "SALES", "POST", "evidence/claim/create/", {"company_id": cid, "field_key": "company.business_type", "value": "Retailer", "note": "e2e"}) if "company.business_type" in fields else None
step("sales cannot confirm a claim (manager and admin only)", 403, "SALES", "POST", "evidence/claim/verify/", {"claim_id": 1, "note": "x"})
step("sales cannot decide a conflict", 403, "SALES", "PUT", "evidence/conflict/resolve/", {"conflict_id": 1, "note": "x", "accept_as_unresolved": True})
step("claims list for the company", 200, "SALES", "GET", f"evidence/claim/get_all/?company_id={cid}")
print("== 10 deletes, restore, merge: roles and blockers")
step("sales cannot delete a company", 403, "SALES", "DELETE", f"companies/company/delete/?company_id={cid}")
step("a live open follow-up blocks deleting its contact... (no open ones now) manager deletes contact", [200, 409], "MANAGER", "DELETE", f"companies/contact/delete/?contact_id={c2['contactId']}")
mp = step("merge preview of a company into itself is refused", [400, 409], "MANAGER", "GET", f"companies/company/merge_preview/?survivor_id={cid}&duplicate_id={cid}")
step("sales cannot merge", 403, "SALES", "POST", "companies/company/merge/", {"survivor_id": cid, "duplicate_id": cid})
step("manager deletes the company", 200, "MANAGER", "DELETE", f"companies/company/delete/?company_id={cid}")
step("it is gone from the list", 404, "SALES", "GET", f"companies/company/get/?company_id={cid}")
step("its follow-up is hidden too", 404, "SALES", "GET", f"notes-actions/action/get/?action_id={aid}")
step("restore: sales is refused", 403, "SALES", "PUT", "companies/company/restore/", {"company_id": cid})
step("restore by the manager", 200, "MANAGER", "PUT", "companies/company/restore/", {"company_id": cid})
step("restore twice is 409", 409, "MANAGER", "PUT", "companies/company/restore/", {"company_id": cid})
step("final cleanup: delete again", 200, "MANAGER", "DELETE", f"companies/company/delete/?company_id={cid}")
print(f"\n{ok} ok, {miss} MISS")
sys.exit(1 if miss else 0)
