# Seeds ONE researched (UNVERIFIED, sourced) claim on a people field for a throwaway company in the SAMPLE database only. Run in ../tradepilot as:
# DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<company id> FIELD=people.email_1 VALUE=<text> .venv/bin/python manage.py shell < l4c-contact-seed.py
# Prints CLAIM=<claim id>. The claim must then be confirmed through the API (evidence/claim/verify/) before a contact can be verified.
import os
from tradepilot_apps.companies.models import Company
from tradepilot_apps.dictionary.models import FieldDefinition
from tradepilot_apps.evidence.models import Source
from tradepilot_apps.evidence.services.evidence_intake import EvidenceIntake

co = Company.objects.get(pk=int(os.environ["CO"]))
source = Source.objects.create(source_type="OFFICIAL_COMPANY", url="https://example.com/team", title="Team page", publisher="Example", compliance_status="PUBLIC_SOURCE")
claim = EvidenceIntake.add_claim(company=co, definition=FieldDefinition.get_live(os.environ["FIELD"]), value=os.environ["VALUE"], source_type="OFFICIAL_COMPANY",
                                 source=source, supporting_evidence="Listed on the team page.", confidence=70, is_ai_generated=True, extracted_by="seed")
print("CLAIM=%d" % claim.claim_id)
