# Pendency + Ticket Deadline Dashboard

## Background & Current System

### How Pendency Works Today

The pendency system tracks **unfulfilled customer orders** from Vinculum (your OMS). Here's the flow:

```mermaid
flowchart TD
    A["Vinculum OMS\n(Orders)"] -->|"Excel/CSV Upload\nor Placeholder Entry"| B["OrderSku Table\n(pendency)"]
    C["Vinculum Stock API"] -->|"Sync or Upload"| D["Products Table\n(available_stock)"]
    B --> E["Pendency Page\n(/project-house/pendency)"]
    D --> E
    E --> F["SKU Summary Tab\n(Gap Analysis)"]
    F -->|"Raise Gap Ticket"| G["Tickets Table\n(ticket_type=Pendency)"]
```

**Key Data Flow:**
1. **Pendency Upload** (`POST /project/orders/bulk`) — User uploads Vinculum's pending orders report (CSV/XLSX with date range). It upserts `OrderSku` records by composite key `(extern_order_no, sku)`. Orders missing from the file within the date range get auto-closed.
2. **Stock Sync** (`POST /project/orders/sync_vinculum_stock` or `/upload_stock`) — Pulls live inventory from Vinculum API or uploads stock sheet. Updates `products.available_stock`.
3. **Placeholder Orders** (`POST /project/orders/upload_placeholder`) — Manually add orders not yet in Vinculum (e.g., offline orders).
4. **Actions Tab** — Shows pendency items marked with **priority_flag** or **remarks**. Includes `actionable_date` for scheduling.
5. **Summary Tab** — SKU-level gap analysis: `total_open_qty - available_stock - active_ticket_qty = gap`. Users raise "Pendency" type tickets to fill gaps.

### How the API Works

| Endpoint | Method | Purpose |
|---|---|---|
| `/project/orders/all` | GET | All non-closed OrderSku records |
| `/project/orders/closed` | GET | Paginated closed orders |
| `/project/orders/actions` | GET | Items with priority_flag or remarks |
| `/project/orders/summary` | GET | SKU-level gap analysis |
| `/project/orders/bulk` | POST | Upload pendency file |
| `/project/orders/upload_stock` | POST | Upload stock file |
| `/project/orders/sync_vinculum_stock` | POST | Live Vinculum stock sync |
| `/project/orders/upload_placeholder` | POST | Add placeholder orders |
| `/project/orders/update_status` | PATCH | Change app_status (Pending/Closed) |
| `/project/orders/update_priority` | PATCH | Toggle priority_flag + actionable_date |
| `/project/orders/update_remarks` | PATCH | Add/edit remarks + actionable_date |
| `/project/orders/tickets/{sku}` | GET | Get active Pendency/Inventory tickets for a SKU |

### Ticket Types in the System

From the `Ticket` model, `ticket_type` is a free-text `String(200)`. Known types include:
- **PMN** — PMN orders (with customer info fields)
- **Customization** / **Customization-Customer-Query** — Custom orders
- **Bulk** — Bulk wholesale orders
- **Pendency** — Gap-filling production tickets
- **Inventory** — Inventory replenishment tickets
- **Packaging** — Packaging tasks
- **Social-ticket** — Social media related
- **General** — Default type

---

## What You Want to Build

A **Deadline Dashboard** that shows tickets of types **PMN** and **Customization** that are:
1. **Priority-marked** tickets
2. **Today's deadline** tickets — grouped in a daily view
3. **Past-deadline (overdue)** tickets — a separate section

With the ability for users to:
- **Add comments/remarks** per ticket (e.g., "Ticket 2495 → BND-0349 raw material not available, can't make today")
- **See ticket status** (but NOT allow Completed/Cancelled — those are filtered out)
- **Maintain/manage** the main ticket info

---

## Proposed Changes

### Backend — New Dashboard API Endpoint

#### [NEW] [deadline_dashboard.py](file:///c:/Users/Utsav/HairDrama_internal/server/core/apis/project/deadline_dashboard.py)

A new Flask Blueprint `deadline_dashboard_bp` with a single endpoint:

**`GET /project/ticket/deadline-dashboard`**

Returns three sections in one API call:

```python
{
  "today_deadline": [...],      # Tickets due today (deadline_date or revised_deadline == today)
  "overdue": [...],             # Tickets past deadline (effective_deadline < today)
  "upcoming_priority": [...]    # Priority-marked tickets with future deadlines
}
```

**Query logic:**
- Filter `ticket_type IN ('PMN', 'Customization', 'Customization-Customer-Query', 'PMN-Customer-Query')`
- Filter `status NOT IN ('Completed', 'Cancelled')`
- Filter `parent_id IS NULL` (main tickets only)
- Join with `User` (owner), `TicketSku` → `Product` for SKU info
- Compute `effective_deadline = COALESCE(revised_deadline, deadline_date)`
- Bucket into today / overdue / upcoming

Each ticket row will include:
```json
{
  "project_id": 2495,
  "project_name": "BND-0349",
  "ticket_type": "PMN",
  "status": "In-Progress",
  "deadline_date": "2026-07-10",
  "revised_deadline": null,
  "effective_deadline": "2026-07-10",
  "owner_name": "john",
  "requester_name": "utsav",
  "remarks": "...",
  "follow_on_remarks": "...",
  "customer_name": "...",
  "skus": [
    { "sku_name": "HD-001", "qty": 10, "completed_qty": 5 }
  ],
  "created_at": "...",
  "days_overdue": 0
}
```

**`POST /project/ticket/deadline-dashboard/add-remark`**

Allows adding follow-on remarks to tickets from the dashboard:
```json
{
  "ticket_id": 2495,
  "remark": "BND-0349 raw material not available, can't make today"
}
```

This appends to the existing `follow_on_remarks` field using `ticket.add_follow_on_remarks(user_name, remark_text)`.

---

#### [MODIFY] [__init__.py](file:///c:/Users/Utsav/HairDrama_internal/server/core/apis/__init__.py)

Register the new blueprint:
```python
from core.apis.project.deadline_dashboard import deadline_dashboard_bp
# Add to ALL_API_ROUTES:
(deadline_dashboard_bp, "/project/ticket"),
```

---

### Frontend — Client Service

#### [NEW] [deadlineDashboardService.ts](file:///c:/Users/Utsav/HairDrama_internal/client/middleware/services/project-house/deadlineDashboardService.ts)

New service class `DeadlineDashboardService` with:
- `getDashboardData()` → calls `GET /project/ticket/deadline-dashboard`
- `addRemark(ticketId, remark)` → calls `POST /project/ticket/deadline-dashboard/add-remark`

---

### Frontend — Dashboard Page

#### [NEW] [page.tsx](file:///c:/Users/Utsav/HairDrama_internal/client/app/project-house/deadline-dashboard/page.tsx)

Simple wrapper page with Suspense fallback.

#### [NEW] [DeadlineDashboardClient.tsx](file:///c:/Users/Utsav/HairDrama_internal/client/components/project/DeadlineDashboardClient.tsx)

The main dashboard component with:

**Layout:**
```
┌─────────────────────────────────────────────┐
│  📋 Deadline Dashboard                      │
│  [PMN] [Customization] [All] (filter tabs)  │
├─────────────────────────────────────────────┤
│  🔴 TODAY'S DEADLINE (count)                │
│  ┌───────────────────────────────────────┐  │
│  │ #2495 | BND-0349 | PMN | In-Progress │  │
│  │ SKU: HD-001 (5/10 done)              │  │
│  │ Owner: John | Customer: ABC Corp     │  │
│  │ 💬 [Add Remark]                      │  │
│  │ Latest: "RM not available" — utsav   │  │
│  └───────────────────────────────────────┘  │
│                                             │
│  ⚠️ OVERDUE (count)                        │
│  ┌───────────────────────────────────────┐  │
│  │ #2380 | CUS-0112 | Customization     │  │
│  │ 3 days overdue | Deadline: Jul 7     │  │
│  │ 💬 [Add Remark]                      │  │
│  └───────────────────────────────────────┘  │
│                                             │
│  📅 UPCOMING PRIORITY (count)               │
│  ┌───────────────────────────────────────┐  │
│  │ #2510 | PMN-0380 | PMN | Priority    │  │
│  │ Deadline: Jul 12 (2 days away)       │  │
│  └───────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
```

**Features:**
- **Filter tabs**: PMN, Customization, All
- **Ticket cards** with: ID, name, type, status, SKU progress, owner, customer
- **Inline remark input**: Textarea that calls the add-remark API, appends to `follow_on_remarks`
- **View existing remarks**: Expandable section showing follow-on remarks history
- **Color coding**: Red for overdue, amber for today, blue for upcoming
- **Click ticket ID** → navigates to ticket detail page (`/project-house/sub_project?id=XXX`)

---

## Open Questions

> [!IMPORTANT]
> 1. **Ticket types to include**: You mentioned PMN and Customization. Should we also include `PMN-Customer-Query` and `Customization-Customer-Query` subtypes?
> 2. **Which users should see this dashboard?** All roles, or specific roles only (currently the overdue endpoint only filters by `requester_id == user_id` — should the dashboard show ALL tickets or only the logged-in user's tickets)?
> 3. **Navigation**: Where should the link to this dashboard live? Under the existing `/project-house` sidebar section?
> 4. **Remark vs Follow-on**: The Ticket model has both `remarks` (set at creation) and `follow_on_remarks` (append-only log). The dashboard comment system should use `follow_on_remarks` since it's an append-only log. Correct?

---

## Verification Plan

### Automated Tests
- Verify the new API endpoint returns correct bucketing (today/overdue/upcoming)
- Verify remark appending works

### Manual Verification
- Navigate to `/project-house/deadline-dashboard`
- Confirm tickets are correctly grouped by today/overdue/upcoming
- Add a remark from the dashboard, verify it appears in the ticket detail page
- Filter by PMN/Customization and verify filtering works
- Click a ticket ID and verify navigation to the detail page
