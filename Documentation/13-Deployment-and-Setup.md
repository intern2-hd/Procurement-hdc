# Deployment & Environment Setup

> Updated 2026-11-05. Current hosting: Azure Container Apps. For releases and
> troubleshooting use [CI/CD deployment](14-CI-CD-Deployment-Guide.md); for renewals
> use [expiry and secret rotation](15-Expiry-and-Secret-Rotation.md).

## 1. Current Azure deployment

| Component | Production | UAT |
| --- | --- | --- |
| Branch / GitHub environment | main / prod | staging / uat |
| Resource group | rg-procure-prod-01 | rg-procure-uat-01 |
| Backend | ca-procure-api-prod-v2 | ca-procure-api-uat |
| Frontend | ca-procure-web-prod | ca-procure-web-uat |
| PostgreSQL server (handover name) | psql-procure-prod-01 | psql-procure-uat-01 |
| Redis resource (verify endpoint/service) | redis-procure-prod-01 | redis-procure-uat-01 |
| Key Vault | kv-procure-prod-01 | kv-procure-uat-01 |
| Runtime managed identity | id-procure-prod-01 | id-procure-uat-01 |

GitHub Actions builds and publishes GHCR images, then updates the existing Azure
apps. Vercel, Render and Supabase were the previous hosting arrangement and are
not the current release targets. Use current environment configuration for public
hostnames and storage destinations. Development hosting is not yet confirmed.

## 2. Configuration locations

Configure six deployment settings per environment in GitHub **Environment secrets**:
AZURE_CLIENT_ID, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID, AZURE_API_BASE_URL,
and PROD_API_HEALTH_URL / PROD_WEB_HEALTH_URL or UAT_API_HEALTH_URL /
UAT_WEB_HEALTH_URL. The full table and portal procedure are in the CI/CD guide.

Backend values belong to that environment's Key Vault and Container App runtime
configuration, with managed-identity access. Key Vault secret -> Container App
secret alias -> container environment variable is an explicit chain. These values
do not populate GitHub secrets. Never copy Production connection strings into UAT.

The runtime inventory includes Flask settings; PGHOST/PGPORT/PGDATABASE/PGUSER/
PGPASSWORD; REDISURL; Azure storage settings; Entra employee SSO settings; email,
OpenWA, Tally and Vinculum configuration; and API keys. See the CI/CD guide for all
35 reported Production alias mappings and the additional MAILRECIPIENT UAT setting.

For local development only, configure private `server/.env` and
`client/.env.local` using test credentials. Example values (not deployed endpoints):

```ini
# Local backend
DBVARIANT=postgres
PGHOST=localhost
PGPORT=5432
PGDATABASE=<local_test_database>
PGUSER=<local_test_user>
PGPASSWORD=<local_test_password>
REDISURL=redis://localhost:6379/0
FLASKENV=development
FLASKSECRETKEY=<local_test_signing_key>
UPLOADFOLDER=uploads/

# Local frontend
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

Next.js embeds NEXT_PUBLIC_API_BASE_URL at build time. Azure builds receive the
appropriate API URL from GitHub; runtime changes alone cannot rewrite the bundle.
FLASKENV may remain production for a deployed UAT app; data/integration destinations
still must be UAT-specific. Keep actual secret values out of source and logs.

## 3. Cloud deployment and upgrade

1. Follow the CI/CD guide for OIDC, GitHub secrets, GHCR access and runtime setup.
2. Promote reviewed changes dev -> staging, validate UAT, then staging -> main.
3. Qualifying pushes build both images and deploy/check backend before frontend.
4. Verify workflow results, revision readiness, login and affected business flows.
5. Record release images; use a reviewed manual rollback if necessary.

The current workflows do not create/check backups or run migrations. Existing
Azure automatic backups remain separate; Production Burstable compute cannot
create native on-demand backups. Image rollback does not restore database data.
No successful live UAT deployment or expiry monitoring is implied by these docs.

---

## 4. Local Development Setup

### Prerequisites

- **Node.js** 18+
- **Python** 3.10+
- **Git**
- Access to an approved local/test PostgreSQL database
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
2. Log in with an approved test user from your local/test database.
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

The commands below are local-development examples. Azure migrations are a separate
reviewed release operation; the image workflows and replica startup do not run
them. Review compatibility, data protection and recovery before a deployed schema
change. Do not execute a generic downgrade on Production.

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
