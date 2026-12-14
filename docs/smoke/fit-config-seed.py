"""SAMPLE DATABASE ONLY. Adds DRAFT commercial-fit setups (backend cfc1f58) to the throwaway sample database: the API cannot make them (they are made in the
backend admin site) and none is ever seeded ACTIVE. An ADMIN activates one through the API. Also fills the sample's Tanshu profile and capability list
(wanted countries, categories, customer types come from there) when they are empty. Run from the backend folder:
  DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/fit-config-seed.py
Set FIT_VERSIONS=2 (default) to add that many drafts; the numbers continue after the highest version. Nothing is written on any other database."""
import os
from django.conf import settings
from tradepilot_apps.scoring.models.fit import FitConfig

name = str(settings.DATABASES["default"]["NAME"])
if not name.endswith("sample.sqlite3"):
    raise SystemExit(f"STOP: this script only runs on sample.sqlite3, not {name}")

highest = max([c.version for c in FitConfig.objects.all()] or [0])
for index in range(int(os.environ.get("FIT_VERSIONS", "2"))):
    FitConfig.objects.create(
        version=highest + index + 1, status="DRAFT",
        weights={"MARKET": 30, "CATEGORY": 25, "CUSTOMER_TYPE": 15, "SIZE": 15, "PRICE": 15},
        wanted_bands=["51-200", "201-500", "501-1000"], wanted_price_positions=["Mid-range", "Premium"], minimum_known_criteria=3,
        description="Sample fit rules: market 30, category 25, customer type 15, size 15, price 15.")
# FIT_FLAWED=1 also adds two drafts that cannot be activated: weights adding up to 90, and no description (for the Settings screen's blocked state).
if os.environ.get("FIT_FLAWED"):
    top = max(c.version for c in FitConfig.objects.all())
    FitConfig.objects.create(version=top + 1, status="DRAFT", weights={"MARKET": 30, "CATEGORY": 20, "CUSTOMER_TYPE": 15, "SIZE": 15, "PRICE": 10},
        wanted_bands=["51-200"], wanted_price_positions=["Premium"], minimum_known_criteria=3, description="Flawed draft: weights add up to 90.")
    FitConfig.objects.create(version=top + 2, status="DRAFT", weights={"MARKET": 30, "CATEGORY": 25, "CUSTOMER_TYPE": 15, "SIZE": 15, "PRICE": 15},
        wanted_bands=["51-200"], wanted_price_positions=["Premium"], minimum_known_criteria=3, description="")
print("fit configs:", [(c.version, c.status) for c in FitConfig.objects.all()])
