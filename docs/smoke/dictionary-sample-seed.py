# SAMPLE DATABASE ONLY. Brings the throwaway sample database's field dictionary up to what the owner approved on the
# main database (2026-12-10): reloads the backend's dictionary file (the DRAFT rows take the new types, owners and
# choices; new rows such as internal.lead_source are added) and approves every DRAFT row as the sample ADMIN, except
# rows the file marks DEPRECATED (the six retired score fields). On main the owner did the approval in the admin site.
# Run from ../tradepilot:
#   DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/dictionary-sample-seed.py
import csv
from collections import Counter
from django.conf import settings
from tradepilot_apps.accounts.models import User
from tradepilot_apps.companies.services.sample_data import DICTIONARY
from tradepilot_apps.dictionary.loading import load_rows, read_rows
from tradepilot_apps.dictionary.models import FieldDefinition

name = str(settings.DATABASES["default"]["NAME"])
if not name.endswith("sample.sqlite3"):
    raise SystemExit(f"STOP: this script only runs on sample.sqlite3, not {name}")

rows = read_rows(DICTIONARY)  # leaves out the DEPRECATED rows, so read those keys from the file itself
with open(DICTIONARY, newline="", encoding="utf-8") as handle:
    retired = {r["field_key"] for r in csv.DictReader(handle) if (r.get("dictionary_status") or "").strip().upper() == "DEPRECATED"}
print("load:", load_rows(rows))
admin = User.objects.filter(role="ADMIN", is_active=True).order_by("pk").first()
approved = 0
for definition in FieldDefinition.objects.filter(dictionary_status="DRAFT").order_by("pk"):
    if definition.field_key in retired:
        continue
    FieldDefinition.approve(definition.pk, admin)
    approved += 1
print("approved:", approved, "left as draft (retired in the file):", sorted(retired))
print(Counter((f.dictionary_status, f.owner_type, f.data_type) for f in FieldDefinition.objects.filter(owner_type="SALES")))
