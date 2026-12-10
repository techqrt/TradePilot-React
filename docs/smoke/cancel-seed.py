# Seeds research runs that look active (PLANNED / RUNNING) or finished on companies of the SAMPLE database only. The sample server has
# research switched off, so the API cannot start one, and no worker runs: a seeded run stays exactly as seeded until it is cancelled.
# Run as (in ../tradepilot): DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true RUNS="<company>:<status>:<requester>,..." \
#   .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/cancel-seed.py
# Refuses any database whose name is not sample.sqlite3. Prints "company:status=run_id" lines.
import os

from django.conf import settings
from django.utils import timezone

from tradepilot_apps.companies.models import Company
from tradepilot_apps.research.models import ResearchRun

assert str(settings.DATABASES["default"]["NAME"]).endswith("sample.sqlite3"), "sample database only"
now = timezone.now()
for item in os.environ["RUNS"].split(","):
    company_id, status, requester = item.split(":")
    finished = status not in ("PLANNED", "RUNNING")
    # A company may hold only one active run: end any earlier seeded one first.
    if not finished:
        ResearchRun.objects.filter(company_id=int(company_id), status__in=["PLANNED", "RUNNING"]).update(
            status="CANCELLED", stop_reason="seed cleanup", finished_at=now)
    run = ResearchRun.objects.create(
        company=Company.objects.get(pk=int(company_id)), objective="Seeded for the stop-run test", status=status,
        max_source_queries=20, max_grounded_queries=4, requested_by_id=int(requester),
        started_at=None if status == "PLANNED" else now, finished_at=now if finished else None,
        stop_reason="seeded" if finished else None)
    print("%s:%s=%d" % (company_id, status, run.run_id))
