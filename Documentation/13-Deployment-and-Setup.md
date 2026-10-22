# Deployment & Environment Setup

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Production Infrastructure

| Component | Provider | URL / Endpoint |
|---|---|---|
| Frontend | Vercel | `https://procure.hairdrama.in` |
| Backend API | Render | `https://hairdrama-internal.onrender.com` |
| Database | Supabase (PostgreSQL) | `aws-0-ap-southeast-1.pooler.supabase.com:6543` |
| Redis Cache | Redis (configured via env) | `REDISURL` env variable |
| File Storage | Azure Blob Storage | `hairdramastorageaccount.blob.core.windows.net` |
| PO Documents | OneDrive (Microsoft Graph API) | Configured via `ONEDRIVE*` env variables |

---

## 2. Environment Variables

### Backend (`server/.env`)

```ini
# ── Flask Core ────────────────────────────────────────────────
FLASKENV=production                  # "development" for local
FLASKSECRETKEY=<your_secret_key>     # Used for JWT signing
UPLOADFOLDER=uploads/                # Directory for uploaded files

# ── Database ──────────────────────────────────────────────────
DBVARIANT=postgres                   # Always "postgres" for Supabase
PGHOST=aws-0-ap-southeast-1.pooler.supabase.com
PGPORT=6543
PGDATABASE=postgres
PGUSER=postgres
PGPASSWORD=<your_supabase_password>

# ── Redis ─────────────────────────────────────────────────────
REDISURL=redis://localhost:6379/0    # Redis connection string

# ── Azure Blob Storage ────────────────────────────────────────
AZURESTORAGECONNECTIONSTRING=<connection_string>
AZURESTORAGEACCOUNTNAME=<account_name>
AZURESTORAGECONTAINERNAME=hairdrama
AZUREBLOBBASEURL=https://<account>.blob.core.windows.net/hairdrama

# ── OneDrive (Microsoft Graph) ────────────────────────────────
ONEDRIVETENANTID=<tenant_id>
ONEDRIVECLIENTID=<client_id>
ONEDRIVECLIENTSECRET=<client_secret>
ONEDRIVEUSERID=<user_id>
ONEDRIVEPRODUCTIMAGESFOLDERID=<folder_id>    # Product images folder
ONEDRIVEPURCHASEORDERSFOLDERID=<folder_id>   # PO documents folder

# ── Email (SMTP) ──────────────────────────────────────────────
MAILDEFAULTSENDER=<sender_email>
MAILUSERNAME=<sender_email>
MAILPASSWORD=<app_password>
MAILPORT=465
MAILRECIPIENT=<recipient_email>
CC=<cc_emails_comma_separated>

# ── API Keys ──────────────────────────────────────────────────
OUTBOUNDAPIKEY=<api_key>             # For product bulk export API

# ── Microsoft Entra SSO ───────────────────────────────────────
# (Additional Entra-specific configuration may be required
#  based on your Azure app registration. Confirm with the
#  deployment team before modifying.)
```

### Frontend (`client/.env.local`)

```ini
NEXT_PUBLIC_API_BASE_URL=https://hairdrama-internal.onrender.com
# For local development:
# NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

> **Security note:** Never commit `.env` or `.env.local` files to version control. Both are listed in `.gitignore`. Credentials must be configured directly in Vercel (for frontend) and Render (for backend) environment variable settings.

---

## 3. Production Deployment

### Frontend — Vercel

1. Connect the repository to Vercel.
2. Set `NEXT_PUBLIC_API_BASE_URL` in Vercel's Environment Variables.
3. Vercel auto-deploys on every push to the `main` branch.
4. Build command: `npm run build`
5. Output directory: `.next`

### Backend — Render

1. Connect the repository to Render.
2. Set all backend environment variables in Render's Environment Variables panel.
3. Start command: `bash start.sh` (which runs Gunicorn via `gunicorn_config.py`)
4. The backend auto-deploys on push to `main`.

### Database Migrations (Render / Production)

Run after deploying a new backend version that includes model changes:

```bash
flask --app core/server.py db upgrade
```

Render can be configured to run this command automatically before starting the server using the Pre-Deploy command setting.

---

## 4. Local Development Setup

### Prerequisites

- **Node.js** 18+
- **Python** 3.10+
- **Git**
- Access to Supabase database credentials
- Access to Redis (local instance or cloud URL)

### Option A: Docker (Recommended)

The fastest way to get everything running locally.

```bash
# 1. Clone the repository
git clone <repo-url>
cd HairDrama-Internal

# 2. Configure environment variables
# Edit docker-compose.yml or create .env files for backend and frontend

# 3. Start both services
docker-compose up --build

# Frontend: http://localhost:3000
# Backend:  http://localhost:8000
```

For local file storage (instead of Azure Blob), use the Azurite emulator included in `docker-compose.yml`:

```bash
docker-compose up -d azurite
```

Then configure the backend `.env` with Azurite credentials:

```ini
AZURESTORAGECONNECTIONSTRING="DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;"
AZURESTORAGEACCOUNTNAME="devstoreaccount1"
AZURESTORAGECONTAINERNAME="hairdrama"
AZUREBLOBBASEURL="http://127.0.0.1:10000/devstoreaccount1/hairdrama"
```

### Option B: Manual Setup

**Step 1 — Backend**

```bash
cd server

# Create and activate virtual environment
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # Mac/Linux

# Install Python dependencies
pip install -r requirements.txt

# Create .env with your credentials (see Section 2 above)

# Run database migrations
flask --app core/server.py db upgrade

# Start development server
flask --app core/server.py run --port=8000 --debug
# Backend running at: http://localhost:8000
```

**Step 2 — Frontend**

```bash
cd client

# Install Node dependencies
npm install

# Create .env.local
# NEXT_PUBLIC_API_BASE_URL=http://localhost:8000

# Start development server
npm run dev
# Frontend running at: http://localhost:3000
```

### Verifying the Setup

1. Open `http://localhost:3000` — you should see the login page.
2. Log in with a user from your Supabase database.
3. The navbar will show only the modules available to your role.
4. Test `GET http://localhost:8000/healthz` — should return `{"status":"healthy"}`.

---

## 5. Backend Architecture (Server)

```
server/
├── core/
│   ├── __init__.py               # App factory — Flask, SQLAlchemy, Redis, CORS, Blueprints
│   ├── server.py                 # Entry point — creates and exports the Flask app
│   │
│   ├── apis/                     # All REST API route handlers
│   │   ├── __init__.py           # Master blueprint registry
│   │   ├── user/
│   │   │   ├── user.py           # Auth: login, JWT, OTP, magic link, Entra, user CRUD
│   │   │   └── role.py           # Role CRUD
│   │   ├── procurement/
│   │   │   ├── mr.py             # Material Requisition endpoints
│   │   │   ├── pr.py             # Purchase Request endpoints
│   │   │   ├── rfq.py            # RFQ endpoints
│   │   │   ├── gate_entry_point.py  # Gate Entry + QC
│   │   │   ├── invoice.py        # Invoice
│   │   │   ├── payments.py       # Payments
│   │   │   ├── open_purchase_order.py  # ERP-imported POs
│   │   │   ├── inventory.py      # Inventory
│   │   │   ├── overview.py       # Procurement dashboard
│   │   │   ├── job_work.py       # Job work orders
│   │   │   ├── mr_department.py / mr_type.py / mr_reason.py / mr_location.py
│   │   │   ├── amount_bifurcation.py / extra_charges_bifurcation.py
│   │   │   ├── sku_bifurcation.py / sku_pr_bifurcation.py
│   │   │   ├── sku_rfq_bifurcation.py / sku_vendor_rfq_bifurcation.py
│   │   │   ├── po_processing_invoice.py
│   │   │   └── schemas.py        # Marshmallow schemas
│   │   ├── purchase_list/        # Purchase List + Shopping endpoints
│   │   ├── dashboard/
│   │   │   ├── combined.py       # Combined dashboard
│   │   │   └── ...               # Other dashboard endpoints
│   │   ├── product/              # Product catalog CRUD
│   │   ├── project/              # Tickets, pendency, sales file uploads
│   │   ├── Worker/               # Production tasks, manufacturing plans
│   │   ├── warehouse/            # Packing, manifests, cycle counts
│   │   └── issue/                # Issues tracker
│   │
│   ├── models/                   # SQLAlchemy ORM models
│   │   ├── user/
│   │   │   ├── user.py           # User model
│   │   │   ├── role.py           # Role model
│   │   │   └── access_request.py # Entra access request model
│   │   ├── procurement/
│   │   │   ├── pr.py / mr.py / rfq.py
│   │   │   ├── gate_entry_point.py / QC_Batch.py
│   │   │   ├── invoice.py / payment.py
│   │   │   ├── open_purchase_order.py
│   │   │   └── sku_pr_bifurcation.py (+ other bifurcation models)
│   │   ├── purchase_list/
│   │   │   └── purchase_list.py  # All purchase list models
│   │   ├── product/
│   │   │   ├── product.py
│   │   │   ├── daily_metrics.py
│   │   │   └── tag.py
│   │   ├── Project/              # Ticket, SubProject, SocialTicket
│   │   ├── Worker/               # ProductionTask, TaskSession, ManufacturingPlan
│   │   ├── warehouse/            # Warehouse models
│   │   ├── issue/
│   │   │   └── issue.py
│   │   └── sales/
│   │       └── sales_data.py     # TopSalesData
│   │
│   └── libs/                     # Shared utility helpers
│       ├── jwt.py                # @check_jwt decorator + JWT create/validate
│       ├── user_helper.py        # @role_required decorator
│       ├── response.py           # APIResponse standard JSON wrapper
│       ├── helpers.py            # get_ist_now(), date utilities
│       └── error.py              # HDCoError — standard error + DB rollback handler
│
├── migrations/                   # Alembic migration files
├── uploads/                      # Uploaded files (local fallback)
├── requirements.txt
├── gunicorn_config.py
├── start.sh
└── Dockerfile
```

---

## 6. Key Backend Patterns

### Authentication Decorators

Every protected route uses two chained decorators:

```python
@blueprint.route('/mr/', methods=['GET'])
@check_jwt
@role_required([1, 2, 7, 10])
def get_all_mrs():
    ...
```

`@check_jwt` decodes the JWT and rejects the request with `401` if invalid or expired.
`@role_required` checks the decoded role against the permitted list and returns `403` if unauthorized.

### Standard Error Handling

All route handlers wrap their logic in a try/except block:

```python
try:
    # ... database operations
    db.session.commit()
    return APIResponse.success(data)
except Exception as e:
    return HDCoError.server_error(rollback_db=True, error=e)
```

`HDCoError.server_error` rolls back any partial DB writes and returns a `500` response with a structured error message.

### Redis Caching

Expensive list endpoints are decorated with Flask-Caching:

```python
@cache.cached(timeout=900, key_prefix="all_mrs")
def get_all_mrs():
    ...
```

Cache is manually invalidated after create/edit operations:

```python
cache.delete("all_mrs")
```

### Background Email Dispatch

Long-running operations (PDF generation, email sending, OneDrive uploads) run in background threads so the API responds immediately:

```python
thread = threading.Thread(target=send_mr_email_in_background, args=(mr_id,))
thread.daemon = True
thread.start()
return APIResponse.success(mr_data)  # Returns immediately
```

---

## 7. Running Database Migrations

```bash
# Create a new migration after changing a model
flask --app core/server.py db migrate -m "describe what changed"

# Apply all pending migrations to the database
flask --app core/server.py db upgrade

# Roll back one migration
flask --app core/server.py db downgrade
```

All migration files are stored in `server/migrations/versions/` and are tracked in version control.

---

## 8. Pre-commit Hooks

The repository uses `pre-commit` (configured in `.pre-commit-config.yaml`) to enforce code quality before every commit:

```bash
# Install pre-commit hooks (one-time setup)
pip install pre-commit
pre-commit install

# Run manually against all files
pre-commit run --all-files
```

The hooks run linting and formatting checks on both Python and TypeScript files.

---

## 9. Security Notes

- Never commit `.env` or `.env.local` files.
- Use strong, randomly generated values for `FLASKSECRETKEY`.
- Rotate database credentials regularly.
- Do not expose the backend URL in client-side code beyond `NEXT_PUBLIC_API_BASE_URL`.
- Azure Blob Storage SAS tokens used for local sync should be scoped minimally and rotated after use.
- The `is_super_admin` flag on user accounts grants elevated access review permissions — assign carefully.
