# Seeds researched claims for ONE throwaway company in the SAMPLE database only (the API cannot create them): a product list, a primary
# category, and a business type, each with a real source page. Run as: DB_ENGINE=sqlite3 DB_NAME=sample.sqlite3 DEBUG=true CO=<company id>
# .venv/bin/python manage.py shell < profile-source-seed.py (in ../tradepilot).
import os
from tradepilot_apps.companies.models import Company
from tradepilot_apps.dictionary.models import FieldDefinition
from tradepilot_apps.evidence.models import Source
from tradepilot_apps.evidence.services.evidence_intake import EvidenceIntake

co = Company.objects.get(pk=int(os.environ["CO"]))
def claim(key, value, kind, url, title, evidence):
    s = Source.objects.create(source_type=kind, url=url, title=title, publisher="Park Life Designs", compliance_status="PUBLIC_SOURCE")
    return EvidenceIntake.add_claim(company=co, definition=FieldDefinition.get_live(key), value=value, source_type=kind, source=s,
                                    supporting_evidence=evidence, confidence=70, is_ai_generated=True, extracted_by="seed")
a = claim("product.primary_product_category", "Pet bowls", "OFFICIAL_COMPANY", "https://www.parklifedesigns.com/", "Park Life Designs home page", "Chic pet bowls.")
b = claim("product.product_categories", ["Accessories", "Pet Bowls", "Placemats", "Toy Baskets", "Treat Jars"], "OFFICIAL_COMPANY", "https://www.parklifedesigns.com/", "Park Life Designs shop", "Shop by category.")
c = claim("company.business_type", "Brand", "B2B_DIRECTORY", "https://www.parklifedesigns.com/pages/about-us", "Directory entry", "Listed as a brand.")
print("PRIMARY=%d" % a.claim_id, "LIST=%d" % b.claim_id, "TYPE=%d" % c.claim_id, sep="\n")
