# Tanshu Vaidik Buyer & Opportunity Intelligence UI

Responsive Bootstrap 5 frontend prototype based on the Tanshu Vaidik logo and requested lead intelligence workflow.

## Open
Open `login.html` in a browser. Demo login: `admin@tradepilot.local` / `admin123`.

## Workflow screens
`workflow.html` → `tanshu-setup.html` → `import-data.html` → `entity-resolution.html` → `research-criteria.html` → `source-enrichment.html` / `trade-search.html` → `evidence-review.html` → `opportunity-scoring.html` → `pipeline.html`.

## Theme
Blue and gold palette sampled visually from the supplied Tanshu Vaidik logo. Default font size remains 1rem with the existing scalable setting. Logo asset: `assets/tanshu-vaidik-logo.png`.

## Notes
This is a frontend prototype with demo interactions. Live government registry, trade data, GLEIF, Apollo, web crawling, LinkedIn, OCR, OSINT and LLM enrichment require backend services, provider-specific credentials, permitted access, source provenance, rate limiting, and compliance review. Do not expose API keys in browser JavaScript.

## Per-record opportunity scoring
Opportunity Scoring is record-level, not batch-level. Upload an Excel/CSV file and each data row creates a separate scoring record. Open “Score record” for a row to save its own 11 dimensions, evidence rationale, recommended product, pitch angle and next action. Records are stored in browser localStorage for this frontend prototype and can be exported as CSV. For production use, persist each record and score in the backend database keyed to the lead/company ID.


### Data source configuration update
ImportGenius and ImportYeti have been removed from the UI, source selectors, demo attribution, and trade-search animation. The interface instead emphasizes government/registry data, UN Comtrade, GLEIF, Apollo, company websites, B2B directories, retailer websites, trade fairs, news, and social/OSINT research.


### Data sources included
- GLEIF
- Government Authorities (official registries and public records)
- Search Engines (public web discovery)
- Website (company website and document research)
- UN Comtrade and Apollo

ImportGenius and ImportYeti are intentionally excluded. These are frontend workflow screens; live source retrieval requires approved backend integrations/adapters.
