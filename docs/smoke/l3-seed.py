# Seeds research gaps (and, with the l4c seed, researched claims) for ONE throwaway company in the SAMPLE database only; the API cannot create gaps.
# Run in ../tradepilot: DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<company id> .venv/bin/python manage.py shell < l3-seed.py
# Prints GAP_A, GAP_B, GAP_C (open gaps on three different fields) and GAP_CO (an open gap about the company, no field).
import os
from tradepilot_apps.companies.models import Company
from tradepilot_apps.dictionary.models import FieldDefinition
from tradepilot_apps.research.models import ResearchGap

co = Company.objects.get(pk=int(os.environ["CO"]))
def gap(key, reason, text):
    return ResearchGap.objects.create(company=co, field_definition=FieldDefinition.get_live(key) if key else None, description=text, reason=reason, recommended_research="Look on the company website.")
a = gap("people.procurement_team_size", "UNKNOWN", "Number of stores was not found.")
b = gap("company.business_type", "AMBIGUOUS", "Two revenue figures were found.")
c = gap("identity.incorporation_date", "UNKNOWN", "Founding year was not found.")
d = gap(None, "NEEDS_VERIFICATION", "The company's identity needs a person's check.")
print("GAP_A=%d\nGAP_B=%d\nGAP_C=%d\nGAP_CO=%d" % (a.gap_id, b.gap_id, c.gap_id, d.gap_id))
