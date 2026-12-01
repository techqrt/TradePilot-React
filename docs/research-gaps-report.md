# Research runs: what is missing and why

For the backend owner. Facts read from the API on 2026-11-27 (server time). No backend code was inspected, so causes the API does not show are not claimed.

## What to fix, most important first

1. **Sales recommendation fields are never filled.** All 31 research fields in "Opportunity sales recommendation" are empty on every researched company, with no research gap explaining why. The last step, `TANSHU_FIT`, ran 0 searches and added no evidence in every run that reached it.
2. **Scores are never calculated.** All 36 derived fields, including opportunity, account fit, buying intent, research confidence and lead score, are empty everywhere. No endpoint calculates or accepts them.
3. **A second run removed values.** On company #50 it added no new field and turned 5 filled fields into open conflicts, because it worded them differently (table below).
4. **Most empty fields have no stated reason.** On #50, 63 of 99 research fields have neither a value, a conflict nor a gap.
5. **Identity cannot be confirmed from what the runs find.** The threshold is 95; the runs ended at 65 or 0. The one run started without an override reason stopped after its first step.

## The runs

| Run | Company | Identity override | How it ended | Server's reason | Identity | Searches | Estimated cost |
|---|---|---|---|---|---|---|---|
| 1 | #50 TanshuVaidik | yes | `STOPPED_THRESHOLDS_MET` | all planned steps finished | 65 | 21 | $0.214292 |
| 2 | #50 TanshuVaidik | yes | `STOPPED_THRESHOLDS_MET` | all planned steps finished | 65 | 22 | $0.186334 |
| 3 | #105 Allbirds | no | `STOPPED_NO_PROGRESS` | identity not confirmed (65 of 95) | 65 | 1 | $0.000966 |
| 7 | #109 Allbirds Test | yes | `STOPPED_THRESHOLDS_MET` | all planned steps finished | 0 | 17 | $0.219906 |

Runs 1 and 2 were started from the frontend with the owner's approval; runs 3 and 7 by the Admin account. Run numbers 4 to 6 are not listed by the API.

## Coverage of the 99 research fields

| Company | With a value | Open conflict | Only a gap | Nothing at all | Sales recommendation filled (of 31) | Derived filled (of 36) |
|---|---|---|---|---|---|---|
| #50 TanshuVaidik (tanshuvaidik.com) | 14 | 5 | 17 | 63 | 0 | 0 |
| #105 Allbirds (allbirds.com) | 2 | 0 | 1 | 96 | 0 | 0 |
| #109 Allbirds Test (allbirds.com) | 16 | 0 | 19 | 64 | 0 | 0 |

Company #50 had 19 research fields with a value after run 1 and 14 after run 2.

## The five conflicts on #50 created by run 2

Each pair says much the same thing. The profile showed no value for any of them. A manager or admin can now decide a conflict in the app; the address conflict was settled the same evening with the run 2 value, so four remain open and #50 has 15 research fields with a value.

| Field | Run 1 value (source) | Run 2 value (source) |
|---|---|---|
| Corporate Office Address | 437 Sector-6 (zaubacorp.com) | 437 Sector-6, Panipat, Haryana, India - 132103 (zaubacorp.com) |
| Business Model | It operates as a manufacturer and B2B supplier specializing in handcrafted home decor and pet utility products (scribd.com) | It operates as a manufacturer and supplier of home décor, textiles, and pet utility products, providing custom prototyping and production services for global clients (scribd.com) |
| Primary Product Category | Handcrafted home textiles and décor (tanshuvaidik.com) | Handmade home decor and pet textiles (scribd.com) |
| Current Supplier Type | Makes its own products using its manufacturing facilities (tanshuvaidik.com) | Makes its own products using internal manufacturing facilities (tanshuvaidik.com) |
| Distribution Model | It sells internationally through export, bulk production, and custom private label solutions to global markets (tanshuvaidik.com) | It primarily sells through export and business-to-business (B2B) channels, delivering its products internationally to markets across the United States, Europe, and Australia (tanshuvaidik.com) |

Suggested: treat a rewording or a fuller form of the same fact (for example an address with the postcode added) as the same value, at least when both come from the same page.

## Identity

- #50 ended at 65 in both runs. The server's gap: "Identity confidence is 65; at least 95 is needed. A second independent source or a person must confirm it."
- Run 3 (#105, no override) stopped after the identity step with "identity not confirmed (65 of 95)"; 10 steps were skipped.
- Run 7 (#109, same website as #105, with override) finished all steps but ended with identity 0.
- Runs that continued past the check report `STOPPED_THRESHOLDS_MET` even though identity was 65 or 0. The frontend therefore shows these as "Finished".
- There is no endpoint for the "person must confirm it" step.

## Smaller problems

- `research/run/get_all` and `evidence/claim/get_all` answer HTTP 500 with the internal error text for `filter_key=companyId&filter_value=abc`.
- `evidence/claim/get_all?company_id=` (empty) returns the claims of every company.
- `groundedQueriesUsed` and `cost.searches` disagree on 7 of the 8 runs (checked 2026-12-01), by up to 12. The API describes `cost.searches` as "Grounded searches that ran (the paid ones)" and gives `groundedQueriesUsed` (held against `maxGroundedQueries`) no description. Please say what each counts, and whether the limit is applied to the paid searches. The app shows both, on separate lines. As counted / paid: run 1: 14/15; run 2: 15/13; run 3: 0/0; run 7: 11/15; run 20: 15/27; run 21: 9/14; run 22: 21/23; run 23: 26/30.
- No parent company, subsidiary or duplicate check is available through the API.

## Appendix A: stated gaps on #50

| Field | Reason | The server's description |
|---|---|---|
| Recent Expansion | Unknown | The search found no dated or described event with a page of its own. |
| Recent Product Launches | Unknown | The search found no dated or described event with a page of its own. |
| Marketplaces | Unknown | The search found no retailer with a page of its own. |
| Online Store URL | Unknown | The pages read did not say. |
| Competitive Situation | Needs verification | The competitive situation is a judgement for a person; the competitor brands found are listed as evidence only. |
| Evidence of Buying Trigger | Needs verification | Whether an event is a buying trigger is a judgement for a person; the events found are listed, not scored. |
| Buying Trigger | Needs verification | Whether an event is a buying trigger is a judgement for a person; the events found are listed, not scored. |
| Recent Trade Fairs | Unknown | The search returned no cited page. |
| Public Staff Contacts | Unknown | The documents read held no person with a name, a quote on the page and contact details. |
| Decision Maker Public Phone | Unknown | No public email or phone number was found for a buying or executive person on the pages and staff lists read. |
| Decision Maker Public Email | Unknown | No public email or phone number was found for a buying or executive person on the pages and staff lists read. |
| Other Relevant Decision Makers | Unknown | No named person with a job title was found on the pages read. |
| Executive Role | Unknown | No named person with a job title was found on the pages read. |
| Executive Decision Maker | Unknown | No named person with a job title was found on the pages read. |
| Buying / Sourcing Role | Unknown | No named person with a job title was found on the pages read. |
| Buying / Sourcing Decision Maker | Unknown | No named person with a job title was found on the pages read. |
| Number of Stores | Needs verification | Online listings do not prove physical stores; this needs store-level evidence (a store locator or a store visit). |
| Retail / Store Presence | Needs verification | Online listings do not prove physical stores; this needs store-level evidence (a store locator or a store visit). |
| Key Retail Customers | Unknown | The search found no retailer with a page of its own. |
| Private Label / Own Brand | Unknown | The pages read did not say. |
| Company LinkedIn Page | Unknown | The pages read did not say. |
| (company) | Ambiguous | Whether this is a company, a brand or both is for a person to confirm. |
| (company) | Below threshold | Identity confidence is 65; at least 95 is needed. A second independent source or a person must confirm it. |

## Appendix B: research fields on #50 with nothing at all

**Opportunity sales recommendation** (31): Likely Buying Need (`opportunity.likely_buying_need`); Products We Can Supply (`opportunity.products_we_can_supply`); Product–Customer Fit (`opportunity.product_customer_fit`); Likely Annual Purchase Potential (`opportunity.likely_annual_purchase_potential`); Estimated Order Size (`opportunity.estimated_order_size`); Expected MOQ (`opportunity.expected_moq`); Expected Buying Frequency (`opportunity.expected_buying_frequency`); Potential India Sourcing Opportunity (`opportunity.potential_india_sourcing_opportunity`); New Category Opportunity (`opportunity.new_category_opportunity`); Private Label Opportunity (`opportunity.private_label_opportunity`); OEM Opportunity (`opportunity.oem_opportunity`); Urgency / Buying Timing (`opportunity.urgency_buying_timing`); Sales Thesis (`opportunity.sales_thesis`); Why Us (`opportunity.why_us`); Recommended Product Selection (`opportunity.recommended_product_selection`); Recommended Sales Angle (`opportunity.recommended_sales_angle`); Key Customer Pain Point (`opportunity.key_customer_pain_point`); Likely Objections (`opportunity.likely_objections`); Recommended Offer (`opportunity.recommended_offer`); Recommended MOQ (`opportunity.recommended_moq`); Recommended Price Position (`opportunity.recommended_price_position`); Recommended Sample Strategy (`opportunity.recommended_sample_strategy`); Recommended Outreach Channel (`opportunity.recommended_outreach_channel`); Recommended Outreach Sequence (`opportunity.recommended_outreach_sequence`); Next Best Action (`opportunity.next_best_action`); Best Email Day Range (`opportunity.best_email_day_range`); Suggested Email Time UTC (`opportunity.suggested_email_time_utc`); Best WhatsApp Day Range (`opportunity.best_whatsapp_day_range`); Suggested WhatsApp Time UTC (`opportunity.suggested_whatsapp_time_utc`); Email Outreach Template (`opportunity.email_outreach_template`); WhatsApp Outreach Template (`opportunity.whatsapp_outreach_template`).

**People decision makers** (17): Contact Person (`people.contact_person`); Phone 1 (`people.phone_1`); Phone 2 (`people.phone_2`); Phone 3 (`people.phone_3`); Email 1 (`people.email_1`); Email 2 (`people.email_2`); Email 3 (`people.email_3`); Executive LinkedIn (`people.executive_linkedin`); Economic Buyer (`people.economic_buyer`); Procurement Buyer (`people.procurement_buyer`); Category Buyer (`people.category_buyer`); Technical / Quality Influencer (`people.technical_quality_influencer`); Final Approver (`people.final_approver`); Decision-Maker Seniority (`people.decision_maker_seniority`); Decision-Maker Influence (`people.decision_maker_influence`); Procurement Team Size (`people.procurement_team_size`); Preferred Contact Channel (`people.preferred_contact_channel`).

**Brand marketing intelligence** (4): Target Customer Segment (`brand.target_customer_segment`); Price Positioning (`brand.price_positioning`); Product Positioning (`brand.product_positioning`); Sustainability Positioning (`brand.sustainability_positioning`).

**Company profile** (3): Status (`company.status`); Estimated Company Size (`company.estimated_company_size`); Estimated Annual Revenue (`company.estimated_annual_revenue`).

**Product category intelligence** (2): Secondary Product Categories (`product.secondary_product_categories`); Seasonality (`product.seasonality`).

**Sales channels distribution** (2): E-commerce Presence (`channels.e_commerce_presence`); Major Sales Channels (`channels.major_sales_channels`).

**Geographic market footprint** (1): Countries Served (`geo.countries_served`).

**Sourcing procurement** (1): Supplier Switching Signal (`sourcing.supplier_switching_signal`).

**Import trade intelligence** (1): Recent Sourcing Signals (`trade.recent_sourcing_signals`).

**Digital presence** (1): Existing Prospect LinkedIn (`digital.existing_prospect_linkedin`).

## Update, later on 2026-11-27 (runs 20 to 22, started by the Admin account)

| Run | Company | Research fields with a value (of 99) afterwards | Open conflicts | Estimated cost |
|---|---|---|---|---|
| 20 | #109 Allbirds Test (second run seen on it) | 23 | 5 | $0.393101 |
| 21 | #122 Patagonia Test | 15 | 0 | $0.212524 |
| 22 | #123 Patagonia Test B | 31 | 0 | $0.342075 |

- The repeat run on #109 again created conflicts (five), as in finding 3.
- Findings 1 and 2 still hold on all three: no field in the sales recommendation module and no derived field has a value.
- Run 2 on #50 recorded open "Unknown" gaps on four fields that already have a value: Marketplaces, Online Store URL, Recent Product Launches and Recent Expansion.

## Suggestions (checked later on 2026-11-27)

- All 38 suggestions on the server were of type `RESEARCH_GAP`, with an empty body and no confidence; no next action, opening message, approach, timing or contact suggestion has been produced.
- A suggestion is not updated when its matter is settled: #6 on company #50, "Decide the conflict on Corporate Office Address", was still `SUGGESTED` after that conflict (#1) was resolved.
- 2026-11-30: #6 was dismissed by hand. #2, "Research: Number of Stores", was accepted; it created a draft follow-up (#207) with no assignee and no due time. The API description says accept creates an action "owned by you", but only the creator is set: confirm which is intended.
- `accept` and `dismiss` also read `suggestion_id` and the reason from the address when there is no body (seen with an id that does not exist).
- A second decision on the same suggestion is refused (409), as documented.

## Research run list (checked 2026-11-30)

- `GET research/run/get_all/` accepts `search_key`, `from_date` and `to_date` and ignores them: a search for a nonsense word and a start date after every run both return all 8 runs, also when `company_id` is given. The app offers no search or date filter on its research screen until this works.
- `sort_by=companyName` is refused ("Unsupported column name").
- `filter_key=companyId&filter_value=abc` still answers 500 with the internal message.

