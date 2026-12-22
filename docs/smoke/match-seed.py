# Seeds product-match rows (the "Product match" card) for ONE throwaway company of the SAMPLE database only: the API cannot create
# them and the sample server has research off. Makes two seeded runs: an older one with 1 row and a newer one with 5 rows (PRIMARY,
# SECONDARY with no percent, SECONDARY, OTHER with a Tanshu product, OTHER with none). Run as (in ../tradepilot):
#   DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<company id> .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/match-seed.py
# Refuses any database whose name is not sample.sqlite3. Prints RUN_OLD, RUN_NEW and CAPS lines.
import os

from django.conf import settings
from django.utils import timezone

from tradepilot_apps.companies.models import Company
from tradepilot_apps.research.models import ResearchRun
from tradepilot_apps.scoring.models.product_opportunity import ProductOpportunity
from tradepilot_apps.tanshu.models import TanshuCapability

assert str(settings.DATABASES["default"]["NAME"]).endswith("sample.sqlite3"), "sample database only"
company = Company.objects.get(pk=int(os.environ["CO"]))
caps = list(TanshuCapability.objects.filter(is_active=True).order_by("pk")[:3]) if hasattr(TanshuCapability, "is_active") else list(TanshuCapability.objects.order_by("pk")[:3])
now = timezone.now()
def run(label):
    return ResearchRun.objects.create(company=company, objective=label, status="STOPPED_THRESHOLDS_MET", max_source_queries=20,
                                      max_grounded_queries=4, requested_by_id=2, started_at=now, finished_at=now, stop_reason="seeded")
def row(r, title, level, percent, cap, why):
    return ProductOpportunity.objects.create(company=company, research_run=r, opportunity_kind="MATCHED_PRODUCT", title=title, match_level=level,
                                             match_percent=percent, capability=cap, rationale=why, generated_by="seed", verification_status="INFERRED")
old, new = run("seed old"), run("seed new")
row(old, "OLDRUN Linen cushion", "OTHER", 10, None, "Seeded older run row.")
row(new, "Cotton cushion cover", "PRIMARY", 100, caps[0], "Material, size and features all match.")
row(new, "Velvet throw", "SECONDARY", None, caps[1], "The type matches; nothing could be compared yet.")
row(new, "Quilted bedspread", "SECONDARY", 67, caps[1], "Two of three specs match.")
row(new, "Ceramic planter", "OTHER", 20, caps[2], "Under half of the specs match.")
row(new, "Garden gnome <b>statue</b>", "OTHER", 0, None, "Tanshu has no such product.")
print("RUN_OLD=%d" % old.run_id); print("RUN_NEW=%d" % new.run_id); print("CAPS=%s" % ",".join(str(c.pk) for c in caps))
