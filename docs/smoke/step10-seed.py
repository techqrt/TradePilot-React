# Seeds legal-entity candidates, aliases and relationships for throwaway companies in the SAMPLE database only (the API cannot create them).
# Run by step10-ui-smoke.cjs as: manage.py shell < step10-seed.py, with env CO=<company id> OTHER=<company id> TAG=<unique letters/digits>.
import os
from tradepilot_apps.companies.models import Company, LegalEntity, CompanyLegalEntity, CompanyAlias, CompanyRelationship
from tradepilot_apps.companies.models.legal_entity_relationship import LegalEntityRelationship
from tradepilot_apps.companies.models.legal_entity_registry_page import LegalEntityRegistryPage
co = Company.objects.get(pk=int(os.environ["CO"])); other = Company.objects.get(pk=int(os.environ["OTHER"])); tag = os.environ["TAG"]
def lei(n): return (tag + "0000000000000000000")[:15] + "%05d" % n
e1 = LegalEntity.objects.create(lei=lei(1), legal_name=f"{co.display_name} GmbH", jurisdiction="DE", entity_status="ACTIVE", registry_name="Handelsregister", registration_number="HRB 1", legal_form="GmbH", registered_address="1 Test Str, Berlin")
e2 = LegalEntity.objects.create(lei=lei(2), legal_name="Completely Different Trading plc", jurisdiction="GB", entity_status="INACTIVE")
parent = LegalEntity.objects.create(lei=lei(3), legal_name="Big Parent Holding AG", jurisdiction="CH", entity_status="ACTIVE")
LegalEntityRelationship.objects.create(child=e1, parent=parent, relationship_type="DIRECT_PARENT")
CompanyLegalEntity.objects.create(company=co, legal_entity=e1)
CompanyLegalEntity.objects.create(company=co, legal_entity=e2)
LegalEntityRegistryPage.objects.create(legal_entity=e1, dataset="isins.related", page_number=1, source_url="u", payload={"data": [1]}, row_count=1, total_rows=1, next_url="")
CompanyAlias.objects.create(company=co, alias_type="TRADING_NAME", value=f"{co.display_name} Trading")
CompanyAlias.objects.create(company=co, alias_type="DOMAIN", value="seed10.example")
CompanyRelationship.objects.create(company=co, related_company=other, relationship_type="PARENT_OF")
CompanyRelationship.objects.create(company=other, related_company=co, relationship_type="RETAIL_PARTNER")
CompanyRelationship.objects.create(company=co, related_name="Some Unlisted Brand", relationship_type="BRAND_OF")
print("seeded", e1.pk, e2.pk, parent.pk)
