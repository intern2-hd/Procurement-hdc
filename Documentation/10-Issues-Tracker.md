# Issues Tracker Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Issues Tracker is an internal reporting and resolution system for operational problems that arise across any department or module. Any team member can report an issue — a procurement discrepancy, a warehouse packing error, a system bug, a vendor complaint, or an inventory gap. Issues are triaged by priority, assigned to an owner, and tracked through resolution and closure.

**URL prefix:** `/issues`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

---

## 2. Sub-pages

| Sub-page | URL | Purpose |
|---|---|---|
| Issues List | `/issues/list` | Full list of all reported issues |
| Issues Overview | `/issues/overview` | Summary statistics and breakdown by type and priority |

---

## 3. Issues List

**URL:** `/issues/list`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

### What It Shows

A searchable, filterable table of all reported issues with:

| Column | Description |
|---|---|
| Issue Type | Category of issue (e.g., `procurement`, `warehouse`, `system`, `vendor`) |
| Reference Type & ID | The specific record this issue is linked to (e.g., Gate Entry #1042) |
| Description | Free-text description of the problem |
| Status | Current lifecycle state |
| Priority | Urgency level |
| Owner | Person responsible for resolving this issue |
| Report Count | How many times this same issue has been reported (deduplication indicator) |
| Created At | When the issue was first reported |
| Last Updated | When the issue was last acted upon |

### Issue Statuses

| Status | Meaning |
|---|---|
| `open` | Reported, not yet being actively worked |
| `in_progress` | Owner has started working on it |
| `resolved` | The underlying problem has been fixed |
| `closed` | Fully closed out, no further action needed |

### Issue Priorities

| Priority | Meaning |
|---|---|
| `low` | Minor inconvenience, can be addressed in regular workflow |
| `medium` | Noticeable impact, should be addressed soon |
| `high` | Significant operational impact, needs prompt attention |
| `urgent` | Blocking operations, requires immediate action |

### Actions Available

| Action | Who Can | Description |
|---|---|---|
| Create Issue | All with access | Report a new issue with type, reference, description, and priority |
| Update Status | Roles 1, 2, 7 (owner) | Move issue through its lifecycle |
| Update Priority | Roles 1, 2, 7 | Change urgency level |
| Assign Owner | Roles 1, 2, 7 | Assign the issue to a responsible person |
| Add Remark | All with access | Post a note or update to the issue |
| Increment Report Count | All with access | Flag that you have also experienced this issue |

### Creating an Issue

Issues can be raised:
1. **Manually** — from `/issues/list` using the "Report Issue" button.
2. **From the Warehouse module** — using the `GapTicketCreatorModal` when a packing discrepancy is detected.
3. **From any module** — any team member can reference any record by its type and ID.

### Linking Issues to Records

Every issue can optionally reference a specific record in the system:
- `reference_type`: The type of record (e.g., `gate_entry`, `mr`, `product`, `ticket`)
- `reference_id`: The ID of that record

This creates a traceable link between an operational problem and the exact record it concerns.

---

## 4. Issues Overview

**URL:** `/issues/overview`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

### What It Shows

High-level summary statistics for management visibility:

- **Total counts:** Open, In Progress, Resolved, Closed
- **By Priority:** Urgent / High / Medium / Low breakdown
- **By Issue Type:** Breakdown by category (procurement, warehouse, system, etc.)
- **SLA tracking:** How long issues have been in each state
- **Trend over time:** Issue volume over the past 30/60/90 days

---

## 5. Key Database Table

**`issues` table**

| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Auto-increment |
| `issue_type` | String | Category (e.g., `procurement`, `warehouse`, `system`) |
| `reference_type` | String | Type of linked record (optional) |
| `reference_id` | Integer | ID of linked record (optional) |
| `description` | Text | Detailed description of the problem |
| `status` | Enum | `open`, `in_progress`, `resolved`, `closed` |
| `priority` | Enum | `low`, `medium`, `high`, `urgent` |
| `owner_id` | Integer FK → User | Responsible person |
| `reporter_id` | Integer FK → User | Who reported it |
| `report_count` | Integer | Deduplication counter |
| `created_at` | DateTime | When first reported |
| `updated_at` | DateTime | Last update timestamp |
| `remarks` | Text | Latest remark or update |

---

## 6. Workflow Diagram

```mermaid
graph TD
    A[Team Member spots problem] --> B[Create Issue]
    B --> C[Set Type, Priority, Reference, Description]
    C --> D[Issue Status: Open]
    D --> E[Manager assigns Owner]
    E --> F[Owner starts working]
    F --> G[Status: In Progress]
    G --> H[Problem resolved]
    H --> I[Status: Resolved]
    I --> J[Manager reviews and closes]
    J --> K[Status: Closed]

    L[Warehouse - Gap Ticket Creator] --> B
    M[Other team member reports same issue] --> N[Increment Report Count]
    N --> D
```

---

## 7. Sequence Diagram — Reporting and Resolving an Issue

```mermaid
sequenceDiagram
    actor Reporter
    actor Owner
    participant UI as Next.js
    participant API as Flask API
    participant DB as PostgreSQL

    Reporter->>UI: Clicks "Report Issue"
    Reporter->>UI: Fills type, priority, description, reference
    UI->>API: POST /issues/
    API->>DB: INSERT issue record
    DB-->>API: Returns issue.id
    API-->>UI: 200 OK
    UI-->>Reporter: Issue created confirmation

    Owner->>UI: Opens /issues/list
    UI->>API: GET /issues/
    API->>DB: Query all issues with filters
    DB-->>API: Issues array
    API-->>UI: 200 OK
    UI-->>Owner: Filtered issue list shown

    Owner->>UI: Updates status to "in_progress"
    UI->>API: PATCH /issues/ {id, status: in_progress}
    API->>DB: UPDATE issue
    DB-->>API: Success
    API-->>UI: 200 OK

    Note over Owner, DB: Owner investigates and fixes the problem

    Owner->>UI: Updates status to "resolved" + adds remark
    UI->>API: PATCH /issues/ {id, status: resolved, remarks: ...}
    API->>DB: UPDATE issue
    DB-->>API: Success
    API-->>UI: 200 OK
    UI-->>Owner: Issue marked resolved
```

---

## 8. Integration with Other Modules

| Module | How Issues Are Created |
|---|---|
| Warehouse | `GapTicketCreatorModal.tsx` — raised when a packing discrepancy is detected during QC |
| Procurement | Manually raised against a Gate Entry, MR, or Invoice record |
| Project House | Social and content tickets can generate Issues for operational follow-up |
| Any module | Any user can report an issue with a reference to any record in the system |

---

## 9. API Reference — Issues

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/issues/` | All authenticated | All issues (filterable by status, priority, type) |
| `POST` | `/issues/` | All authenticated | Create new issue |
| `PATCH` | `/issues/` | All authenticated | Update issue (status, priority, owner, remarks) |
| `GET` | `/issues/overview` | All authenticated | Summary statistics and breakdown |
