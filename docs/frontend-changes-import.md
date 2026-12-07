# API changes: import data

For the frontend developer. This answers "Import" in `backend-request.md`. It is not committed or deployed yet. Full field lists are in `docs/api-contract.md`.

## The four steps

| Screen step | Call |
|---|---|
| 1. Upload | `POST intake/import/create/` |
| 2. Map fields | `PUT intake/import/update_mapping/` |
| 3. Validate | `GET intake/import/row/get_all/?batch_id=` |
| 4. Import | `PUT intake/import/run/` |

Also: `GET intake/import/get/?batch_id=`, `GET intake/import/get_all/` (past imports) and `DELETE intake/import/delete/?batch_id=` (cancel an upload that was not run).

Anyone signed in can upload. Only the uploader, a manager or an admin can see, map, run or cancel an upload.

## 1. Upload

Send `multipart/form-data` with one field, `file`. With axios, pass a `FormData` object and do not set `Content-Type` yourself. A JSON body gets 415.

- `.csv` (UTF-8, comma separated) or `.xlsx`. Old `.xls` is refused. Only the first sheet is read.
- The first row must contain the column names. Empty rows are ignored.
- At most 1,000 rows, 100 columns and **10 MB**. Change the screen's "Maximum 25 MB".
- A refused file answers 400 with the reason under `file`.

The answer (201) has `batchId`, `columns`, `rowCount` and `suggestedMapping`. Blank column names come back as `Column 3`, repeated ones as `Name (2)`.

## 2. Map fields

```json
{"batch_id": 4, "mapping": {"company_name": "Company", "website": "Web", "contact_email": "Email"}}
```

Keys are our fields, values are column names from the file. Pre-fill the screen from `suggestedMapping`; nothing is mapped until you save. Saving replaces the whole mapping.

| Field | Goes to | Rule |
|---|---|---|
| `company_name` | Company | Required |
| `website` | Company | A domain or address |
| `country` | Company | Two-letter code or a common English name |
| `product_category`, `buyer_type` | Profile, saved as user-provided | Up to 255 characters |
| `contact_name` | Contact | Needed if any other contact field in the row is filled |
| `contact_job_title`, `contact_email`, `contact_phone` | Contact | |
| `stage`, `opportunity_value`, `probability`, `expected_order_date` | Pipeline | Same rules as typing them in. Date as `2027-03-01` (Excel date cells work); value without thousands separators |
| `note` | A note on the company | Up to 5,000 characters |

Other columns (HS code, lead source and so on) are kept with the row and saved nowhere else.

## 3. Validate

Each row has `rowNumber` (as in the spreadsheet), `state`, `values` (by column name), `errors` (`field`, `message`), `duplicate` and `companyId`.

| `state` | Meaning |
|---|---|
| `READY` | Will be imported |
| `ERROR` | Will be skipped |
| `DUPLICATE` | Will be skipped unless you ask for it. `duplicate` says why (`SAME_WEBSITE`, `SAME_NAME_AND_COUNTRY`) and points at an existing `companyId` or an earlier `rowNumber` |

Filter with `state`. Page with `page_num` and `limit` (up to 100). `sort_order=desc` reverses file order. Search, date and `filter_key` parameters are refused here. 409 until a mapping is saved.

To count rows per state, call once per state and read `totalCount`.

## 4. Import

```json
{"batch_id": 4, "include_duplicate_rows": [3, 9]}
```

- The answer has `importedCount`, `skippedCount`, `failedCount` and `status`.
- Afterwards each row's `state` is `IMPORTED` (with `companyId`), `SKIPPED_ERROR`, `SKIPPED_DUPLICATE` or `FAILED`.
- An import runs once. To fix skipped rows, upload a corrected file.
- A large file can take a while (1,000 full rows took 19 seconds on a development machine). Show progress and set a long timeout. If the request is cut off and `status` is still `PENDING`, send the same call again: imported rows are not repeated.
- Existing companies are never changed. New ones belong to the uploader.
- **No research runs for imported companies.** They appear as pending in the scoring queue.

## Not included

Trade records, updating existing companies from a file, and old `.xls` files.
