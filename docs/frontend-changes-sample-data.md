# Sample data for developing screens

For the frontend developer. This answers "Sample data" in `backend-request.md`. It is not committed yet.

## How to use it

You need the backend set up as in `docs/README.md` (virtual environment, requirements, a `.env` with `SECRET_KEY`, and your frontend's origin in the CORS setting).

```bash
./scripts/sample.sh              # http://127.0.0.1:8000
PORT=8001 ./scripts/sample.sh    # another port
```

The first run creates `sample.sqlite3`, fills it and starts the app. It prints three logins, **only on that first run**:

| Email | Role |
|---|---|
| `admin@tradepilot.example` | ADMIN |
| `manager@tradepilot.example` | MANAGER |
| `sales@tradepilot.example` | SALES |

Later runs keep your data and changes. To start again, or if you lost the passwords, delete `sample.sqlite3` and run the script. If you were signed in to another database, sign in again.

Web research is off and no worker runs.

## What is in it

| Data | Contents |
|---|---|
| Companies | 12 from your list, with country, product category and `.example` websites |
| Pipeline | Research 2, Contacted 1, Qualified 1, Quotation 1 (Nordic Nest AB), Won 1, no stage 6 |
| Scores | 10 manual scores. Your typed figures, plus Alpine Living 55 (medium) and Urban Habitat 25 (low). Northstar Retail is pending with a "not enough data" system score; Parklife Design was never scored |
| Contact | James Davis at Westfield Home |
| Evidence | All five verification statuses, one restricted source, one open conflict (Nordic Nest AB), two research gaps |
| Suggestions | One of each type, on Westfield Home |
| Follow-ups and notes | One overdue, two open for later, one draft, one done; two notes |
| Tanshu capabilities | Two, named "Sample: ..." |

Follow-up and order dates are set relative to the day you create the file, so recreate it when they grow old.

## Do not rely on

- The scoring config (High 70 and above, Medium 40 to 69) is made up. The real configuration has no tiers yet.
- Score values, rationales, notes and suggestions are placeholders.

## Not included

Trade records, shipment counts, discovery results, saved searches, entity-resolution matches and dashboard totals (the backend has nowhere to store them), HS code and lead source (no field), and the 250 imported scoring records (depends on import).
