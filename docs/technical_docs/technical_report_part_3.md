# HairDrama-Internal: Comprehensive Engineering Report (Part 3/4)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

> [!NOTE]
> This is Part 3 of the 4-part comprehensive engineering report for the HairDrama-Internal project. This section covers Authentication, Realtime features, Background Tasks, Performance Analysis, Security Audits, and Scalability limitations.

---

## SECTION 13 — AUTHENTICATION

### Overview

Authentication in this project is strictly stateless, utilizing JSON Web Tokens (JWT). The system completely avoids session cookies, making the API purely RESTful and highly decoupled from the Next.js frontend.

### The JWT Flow

1. **Login:** User submits email/password to a `/login` endpoint (or similar auth route). Flask verifies the password using `Flask-Bcrypt`.
2. **Token Generation:** `create_jwt(user_id, role)` inside `server/core/libs/jwt.py` generates a token using `PyJWT`. It embeds the `user_id`, `role`, and an expiration time (`exp`) of 10 hours.
3. **Storage:** The Next.js client stores this token in a Zustand store (`authStore.ts`) and possibly `localStorage` for persistence.
4. **Protected Routes:** The frontend attaches the token as a `Bearer` token in the `Authorization` header of every Axios/TanStack Query request.

### Backend Authorization (`@check_jwt` & `@role_required`)

Every protected Flask route utilizes a custom `@check_jwt` decorator.

- **Why custom?** Instead of using `Flask-JWT-Extended`, the developer wrote a bespoke implementation in `jwt.py`. This allows for highly customized, structured audit logging (`_audit("jwt_expired")`, `_audit("jwt_invalid")`) for security monitoring.
- **RBAC (Role-Based Access Control):** A secondary decorator `@role_required([1, 2, 4, 7, 10])` is chained to endpoints. After `check_jwt` extracts the user's role ID from the token, `role_required` ensures the ID is within the allowed list for that specific action (e.g., Warehouse staff cannot approve Purchase Orders).

### Security Risks

- **Token Revocation:** Because JWTs are stateless, there is no easy way to revoke a token before its 10-hour expiration if an account is compromised. The project does not currently implement a token blacklist/blocklist in Redis.

---

## SECTION 14 — REALTIME

### Socket Architecture Status

The infrastructure for realtime communication exists but is **currently disabled/commented out**.

- **Frontend:** `socket.io-client` (^4.8.1) is installed in `client/package.json`.
- **Backend:** `Flask-SocketIO` (5.5.1) and `python-socketio` are present in `requirements.txt`. Code for initializing `SocketIO` with a Redis message queue is written in `server/core/__init__.py` but heavily commented out.

### Intended Architecture

If re-enabled, the architecture is designed around user-specific rooms.

- **Rooms:** The server binds `join_room(email_address)` upon connection.
- **Emitters:** When a background task (like parsing a 10,000-row Blinkit Excel file) completes, the server would emit a `task_complete` event directly to the specific user's email room.
- **Listeners:** The Next.js client would listen for these events and trigger a TanStack Query invalidation to refresh the UI immediately without requiring the user to manually refresh the page.

---

## SECTION 15 — BACKGROUND TASKS

### Current Implementation: Python `threading`

Instead of a dedicated task queue, the project currently spawns background threads directly inside the HTTP request cycle for long-running operations.

- **Example:** In `mr.py`, `mrsendMail()` is wrapped in a `threading.Thread(target=send_mr_email_in_background)`.
- **Why?** It immediately returns a `200 OK` to the frontend while the server spends ~3-5 seconds generating PDFs, connecting to OneDrive, and sending SMTP emails.

### The Redis/RQ Dilemma

The codebase has `rq` (Redis Queue) and `redis` installed. Code referencing `task_queue = Queue("default", connection=redis)` exists in `__init__.py` but is commented out, just like the SocketIO implementation.

### Failures and Retries

- Because the system relies on `threading`, **there is no retry mechanism**. If the SMTP server drops the connection while sending an MR approval email, the thread dies silently, and the email is never sent.
- **Optimization Required:** Moving these threads to RQ workers is essential. RQ provides automatic retries, failure queues (`failed` registry), and prevents the Gunicorn web server from running out of memory due to orphaned threads.

---

## SECTION 16 — PERFORMANCE ANALYSIS

### Frontend Performance

- **The Good:** TanStack Query prevents duplicate API calls. `OptimizedCombobox` uses `@tanstack/react-virtual` to render only the visible items in lists of thousands of SKUs, preventing the DOM from crashing. Heavy forms (like `add-mr-form.tsx`) use `use-debounce` to prevent validation logic from firing on every single keystroke.
- **Bundle Size:** Utilizing `radix-ui` primitives instead of massive component libraries (like Material UI) keeps the initial JavaScript bundle relatively small. `browser-image-compression` ensures users don't upload 10MB phone pictures of invoices, drastically saving bandwidth.

### Backend & Database Performance

- **The Good:** Strict use of SQLAlchemy's `selectinload` (e.g., `selectinload(cls.advances)`). This turns what would normally be an N+1 query nightmare (1 query for an MR, + 50 queries for 50 SKUs) into exactly 2 optimized SQL queries.
- **The Bad:** The `MR.get_all_with_priority()` method executes a heavy `db.func.bool_or` aggregation joined across multiple tables. To mitigate this, the developer wrapped the endpoint in `@cache.cached(timeout=900)`, moving the read load to Redis.

---

## SECTION 17 — SECURITY AUDIT

### Strengths

1. **No SQL Injection:** By exclusively using SQLAlchemy's ORM and parameterized raw SQL (`text("UPDATE... WHERE id = :line_item_id")`), the system is immune to standard SQL injection.
2. **Audit Logging:** The custom `jwt.py` implementation explicitly logs `jwt_invalid_format` and `jwt_expired` events, making it easy to set up Datadog/CloudWatch alerts for brute-force attacks.
3. **CORS Validation:** `Flask-Cors` is implemented to ensure only the authorized Next.js domain can hit the API.

### Vulnerabilities

1. **File Uploads:** In `Blinkit_file_processing.py`, Excel files are uploaded and processed. If `werkzeug.utils.secure_filename` is bypassed or configured incorrectly, path traversal attacks are possible.
2. **Secrets Management:** `.env` variables contain highly sensitive OneDrive Tenant IDs and Database passwords. These must be migrated to AWS Secrets Manager or Azure Key Vault for production.
3. **Rate Limiting:** There is no explicit rate limiting (e.g., `Flask-Limiter`) on the `/login` or `/create` endpoints, making the system susceptible to DDoS or credential stuffing.

---

## SECTION 18 — SCALABILITY

### How far can this scale?

#### 100 to 1,000 Users (Current State)

The system will run perfectly. Next.js serves the UI efficiently, and PostgreSQL + Flask can handle a few concurrent internal employees pushing purchase orders without breaking a sweat.

#### 10,000 Users

- **Bottleneck 1: Database Connections:** Gunicorn running standard sync workers will exhaust the PostgreSQL connection pool. `pool_size: 10` and `max_overflow: 3` (defined in `__init__.py`) will queue requests, causing 504 Gateway Timeouts.
- **Solution:** Implement `PgBouncer` for connection pooling. Switch Gunicorn to use asynchronous `gevent` workers.

#### 100,000 to 1 Million Users

- **Bottleneck 2: Threading:** The Python `threading.Thread` approach for emails and file processing will immediately crash the server. 100,000 threads will cause an Out-Of-Memory (OOM) kill by the OS.
- **Solution:** Uncomment the `rq` (Redis Queue) implementation. Spin up dedicated background worker dynos/containers whose sole job is pulling tasks off the Redis queue.
- **Bottleneck 3: Monolith Architecture:** The `server/core/apis` directory is currently a monolith. At this scale, "Project House / File Processing" (which uses heavy `pandas` logic) must be separated into its own microservice so it doesn't steal CPU cycles from the core Procurement endpoints.

---

_(End of Part 3. Please ask to proceed to Part 4 to cover Design Patterns, DevOps, Code Quality, Suggested Improvements, the Learning Guide, and the Executive Summary.)_
