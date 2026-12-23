"""Sample database ONLY. Adds one suggestion shaped like the new sales-angle rule (backend 8b8701d) to the company in CO.
Run from the backend folder:
  DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<id> .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/step48-seed.py
(The research engine cannot run on the sample server, so the rule output is imitated: the title and body copy the backend note.)"""
import os
from django.conf import settings
from tradepilot_apps.companies.models import Company
from tradepilot_apps.notes_actions.models import ActionSuggestion
if not str(settings.DATABASES["default"]["NAME"]).endswith("sample.sqlite3"):
    raise SystemExit("STOP: sample.sqlite3 only")
company = Company.objects.get(pk=int(os.environ["CO"]))
rows = [
    ("Sales angle: Cotton cushion cover with Tanshu Cushion covers", "Match 100%. Tanshu's own price is 4.50 USD.", "HIGH", "rules:angle:1"),
    ("Sales angle: Velvet throw with Tanshu Throws", "Match: not compared. Tanshu has not entered a price for this product.", "MEDIUM", "rules:angle:2"),
]
for title, body, hint, key in rows:
    ActionSuggestion.objects.get_or_create(company=company, dedupe_key=key, defaults=dict(
        suggestion_type="NEXT_ACTION", title=title, body=body, rationale="A product of theirs matches one of ours.", priority_hint=hint,
        generated_by="rules", verification_status="INFERRED"))
print("angles:", ActionSuggestion.objects.filter(company=company, suggestion_type="NEXT_ACTION").count())
