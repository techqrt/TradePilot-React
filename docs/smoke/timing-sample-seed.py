"""Sample database ONLY. Adds three suggestions shaped like the new timing and approach rules (backend ef26ba0) to the sample company that already holds
the made-up TIMING and APPROACH suggestions, copying their evidence. Run from the backend folder:
  DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 .venv/bin/python manage.py shell < ../tanshu-react-conversion/docs/smoke/timing-sample-seed.py
(The research engine cannot run on the sample server, so the rule output is imitated: titles, texts and windows copy the backend's own tests.)"""
import os
from tradepilot_apps.notes_actions.models import ActionSuggestion
TAG = os.environ.get('SEED_TAG', '9001')  # a new tag adds three more waiting suggestions
base_t = ActionSuggestion.objects.get(suggestion_type="TIMING", generated_by="sample-data")
base_a = ActionSuggestion.objects.get(suggestion_type="APPROACH", generated_by="sample-data")
rows = [
    (base_t, f"rules:event:{TAG}", "Good time to reach out: Kids range launched", "Product Launch: Kids range launched, reported on 2026-12-01. A change like this is often when they buy.", "Next 30 days", "HIGH"),
    (base_t, f"rules:trigger:{TAG}", "Buying trigger: New store opening in Q1", "The researched buying trigger is: New store opening in Q1.", "Within the next quarter", "MEDIUM"),
    (base_a, f"rules:fair:{TAG}", "Meet them at Ambiente Frankfurt", "Research found that they take part in Ambiente Frankfurt. Meeting in person there is a way in.", "2027-02-05", "MEDIUM"),
]
for base, key, title, why, window, hint in rows:
    if ActionSuggestion.objects.filter(company=base.company, dedupe_key=key).exists():
        continue
    claims = list(base.evidence_claims.all())
    new = ActionSuggestion.objects.create(
        company=base.company, suggestion_type=base.suggestion_type, title=title, body="", rationale=why, suggested_window=window, priority_hint=hint,
        generated_by="rules", dedupe_key=key, verification_status=base.verification_status, confidence=base.confidence)
    new.evidence_claims.set(claims)
print("seeded", ActionSuggestion.objects.filter(generated_by="rules", dedupe_key__startswith="rules:").count())
