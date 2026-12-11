# Seeds DRAFT scoring setups into the SAMPLE database only (the API cannot create one; on a real server they are made in the backend
# admin site). Three drafts after the newest version: a ready one (the active setup's content, a "SAMPLE draft" formula), one whose weights
# add up to 90 and one with no formula description (both cannot be activated: 409).
# Run as (in ../tradepilot): DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true \
#   .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/scoring-config-seed.py
# Refuses any database whose name is not sample.sqlite3. Prints "ready=<id> badweights=<id> noformula=<id>".
from django.conf import settings
from django.db.models import Max

from tradepilot_apps.scoring.models import ScoringConfig

assert str(settings.DATABASES["default"]["NAME"]).endswith("sample.sqlite3"), "sample database only"
base = ScoringConfig.objects.filter(status="ACTIVE").first() or ScoringConfig.objects.order_by("-version").first()
top = ScoringConfig.objects.aggregate(top=Max("version"))["top"] or 0
made = {}
for offset, kind in enumerate(("ready", "badweights", "noformula"), start=1):
    weights = dict(base.weights)
    if kind == "badweights":
        first = next(iter(weights))
        weights[first] = weights[first] - 10
    config = ScoringConfig.objects.create(version=top + offset, status="DRAFT", weights=dict(base.weights),
                                          formula_description="SAMPLE draft for the setup screen test",
                                          priority_thresholds=base.priority_thresholds, minimum_data_rules=base.minimum_data_rules)
    # Written past save(): a broken draft is exactly what the test needs.
    ScoringConfig.objects.filter(pk=config.pk).update(weights=weights, formula_description="" if kind == "noformula" else config.formula_description)
    made[kind] = config.pk
print(" ".join("%s=%d" % item for item in made.items()))
