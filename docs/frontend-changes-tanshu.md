# API changes: Tanshu setup

For the frontend developer. Not committed or deployed yet. Field-level details are in `docs/api-contract.md`. Everyone signed in can read; only MANAGER and ADMIN can write.

| Endpoint | What it does |
|---|---|
| `GET tanshu/capability/get_all/` | Active capabilities, by category then product. `search_key` (product, category, description), `category`, paging |
| `GET tanshu/capability/get/` | `capability_id` |
| `POST tanshu/capability/create/` | Required: `category`, `product_name`. Optional: `description`, `differentiators`, `materials`, `target_markets`, `certifications` (lists), `moq_min`, `moq_max`, `price_min`, `price_max`, `price_currency` (3 letters), `lead_time_days` |
| `PUT tanshu/capability/update/` | `capability_id` and what changes. `null` clears a number or currency; `[]` clears a list |
| `DELETE tanshu/capability/delete/?capability_id=` | Removes it from every list |
| `GET tanshu/profile/get/` | The one company profile; empty until first saved |
| `PUT tanshu/profile/update/` | Any of `company_name`, `website`, `overview`, `target_customer_types`, `target_markets` (lists), `sales_strengths`, `sourcing_strengths` |

- Send JSON. Lists hold at most 50 texts.
- A price needs a currency, and a low value cannot be above the high one (400 naming the field).
- Prices come back as numbers.
- There is no draft state: drop the "Save draft" button.
- Product recommendations appear on a company after its next research run. Matching compares words in the company's product categories with the capability's category, product name and description, so descriptive text matches better.
