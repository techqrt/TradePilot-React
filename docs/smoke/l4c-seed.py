# Seeds researched (AI-style, UNVERIFIED, with a source) evidence claims for ONE throwaway company in the SAMPLE database only; the API cannot
# create them. Run as: DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<company id> .venv/bin/python manage.py shell < l4c-seed.py (in ../tradepilot).
# Prints "KEY=claim_id" lines: OK (can be confirmed), OK2 (second one, same company), NOEVID (no quoted line), RESTRICTED (restricted source),
# CONF_A and CONF_B (disagree, so they sit in a conflict).
import os
from tradepilot_apps.companies.models import Company
from tradepilot_apps.dictionary.models import FieldDefinition
from tradepilot_apps.evidence.models import Source
from tradepilot_apps.evidence.services.evidence_intake import EvidenceIntake

co = Company.objects.get(pk=int(os.environ["CO"]))
def src(kind, title, status="PUBLIC_SOURCE"):
    return Source.objects.create(source_type=kind, url="https://example.com/" + title.replace(" ", "-").lower(), title=title, publisher="Example", compliance_status=status)
def claim(key, value, source, evidence, kind=None):
    return EvidenceIntake.add_claim(company=co, definition=FieldDefinition.get_live(key), value=value, source_type=source.source_type, source=source,
                                    supporting_evidence=evidence, confidence=70, is_ai_generated=True, extracted_by="seed")
ok = claim("company.business_type", "Retailer", src("OFFICIAL_COMPANY", "About us"), "We are a home goods retailer.")
ok2 = claim("company.status", "Active", src("OFFICIAL_COMPANY", "Company status page"), "Trading since 2001.")
noev = claim("company.corporate_office_address", "1 High Street, Leeds", src("B2B_DIRECTORY", "Directory page"), "x")
type(noev).objects.filter(pk=noev.pk).update(supporting_evidence="")
res = claim("identity.website_domain", "https://example.com", src("NEWS_PRESS", "Restricted press", "RESTRICTED"), "Press mentions the site.")
a = claim("people.contact_person", "Anna Meyer", src("OFFICIAL_COMPANY", "Team page"), "Our buyer is Anna Meyer.")
b = claim("people.contact_person", "Bernd Vogel", src("B2B_DIRECTORY", "Directory entry"), "Contact: Bernd Vogel.", "B2B_DIRECTORY")
print("OK=%d" % ok.claim_id, "OK2=%d" % ok2.claim_id, "NOEVID=%d" % noev.claim_id, "RESTRICTED=%d" % res.claim_id, "CONF_A=%d" % a.claim_id, "CONF_B=%d" % b.claim_id, sep="\n")
