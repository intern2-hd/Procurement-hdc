# Production Management & Workers Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Production Management & Workers Module covers everything that happens on the factory floor — from planning what to manufacture, to assigning tasks to individual workers, to tracking progress in real time. It provides two distinct interfaces: an **admin view** for production managers to plan and monitor, and a **worker view** for production floor workers to see and update their own tasks.

The module consists of two URL sections:
- `/worker-task-master` — Admin/management interface (Roles 1, 2, 3, 4, 5, 7, 10)
- `/workers` — Worker-facing interface and management (Role 13 for worker dashboard; Roles 1, 7, 10 for management)

---

## 2. Sub-pages at a Glance

| Sub-page | URL | Who Uses It | Purpose |
|---|---|---|---|
| Production Tasks | `/worker-task-master/production-task` | Managers | Create and assign tasks to workers |
| Admin Dashboard | `/worker-task-master/production-dashboard` | Managers | Overview of all workers' performance |
| TV Board (Daily Display) | `/worker-task-master/production-tv-view` | Factory floor (TV) | Large-screen real-time production board |
| SKU Summary | `/worker-task-master/production-sku-summary` | Managers | Per-SKU production totals |
| Manufacturing Plan | `/worker-task-master/Prodcution_mfg_plan` | Managers | Planned manufacturing schedule |
| Worker Dashboard | `/workers/workers_page` | Workers (Role 13) | Personal task view for floor workers |
| Workers Management | `/workers` | Admin/Dev | Create, edit, delete worker accounts |

---

## 3. Production Tasks

**URL:** `/worker-task-master/production-task`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10

### What It Is

Production tasks are the core unit of work assignment on the factory floor. Each task assigns a specific worker to produce a specific product (SKU) in a specific quantity by a specific time. Workers are tracked individually.

### What the Page Shows

- List of all production tasks with: Worker name, Product (SKU), Target quantity, Completed quantity, Status, and start/end session timestamps
- Filter by worker, status, and date

### Task Lifecycle

```
Manager creates task
(worker, SKU, target qty, due time)
              │
              ▼
Task Status: Pending
              │
              ▼
Worker starts the task
→ Task Session begins
→ Status: In Progress
→ Start time recorded
              │
              ▼
Worker completes task (or manager marks complete)
→ Task Session ends
→ Completed qty recorded
→ Status: Completed
→ Duration calculated
→ SLA check: Was it completed within target time?
```

### Actions Available

| Action | Who Can | Description |
|---|---|---|
| Create Task | Roles 1, 2, 7 | Assign a new task to a worker with target qty and SKU |
| Edit Task | Roles 1, 2, 7 | Modify target, worker, or SKU |
| Start Task | Worker (via worker dashboard) | Begins the task session and timer |
| Complete Task | Worker / Manager | Marks task done; records completed qty |
| View Sessions | Managers | See all work session timestamps for a task |

### Data Sources

- `GET/POST /worker/productionTask/`
- Sessions: `GET /worker/taskSessions/`

---

## 4. Admin Production Dashboard

**URL:** `/worker-task-master/production-dashboard`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10

### What It Shows

A summary view of all workers' productivity:
- Completion rate per worker (tasks completed vs total assigned)
- Total units produced vs target
- Task status breakdown: Pending / In Progress / Completed / Overdue
- SLA breach count — tasks completed outside the target window
- Worker-level drill-down

---

## 5. TV Board (Daily Display Board)

**URL:** `/worker-task-master/production-tv-view`
**Access:** All authenticated roles (designed for public display)

### What It Is

A full-screen, auto-refreshing display board designed to be shown on a television or large monitor on the production floor. Workers can glance at the board to see today's targets and current progress without needing individual devices.

### What It Shows

- Today's production targets by SKU
- Actual completed quantities vs targets — with visual progress indicators
- Worker-level contributions
- Real-time updates (auto-refreshes on an interval)

---

## 6. SKU Summary

**URL:** `/worker-task-master/production-sku-summary`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10

### What It Shows

A per-SKU rollup of production progress:
- Total target quantity for the current period
- Total completed quantity
- Remaining to produce
- Percentage completion

Useful for production planners to see at a glance which SKUs are on track and which need attention.

---

## 7. Manufacturing Plan

**URL:** `/worker-task-master/Prodcution_mfg_plan`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10

### What It Is

The manufacturing plan is a formal schedule of what needs to be produced and when. Plans are created by production managers based on:
- Pendency data from Project House (which platform orders need fulfillment)
- Current inventory levels
- BOM definitions from Product Master (which raw materials are needed)

### What the Page Shows

- List of all manufacturing plan entries with: SKU, planned quantity, planned start date, planned end date, and status
- Ability to create and manage plan entries

### Actions Available

| Action | Description |
|---|---|
| Create plan entry | Set SKU, target quantity, and planned dates |
| Edit plan entry | Modify quantities or dates |
| View plan | Overview of all scheduled production runs |

### Data Sources

- `GET/POST /worker/manufacturing-plan/`

---

## 8. Worker Dashboard (Worker View)

**URL:** `/workers/workers_page`
**Access:** Role 13 (Worker — Production) only

### What It Is

A simplified, personal dashboard for production floor workers. This is what a worker sees when they log into the system. It shows only their own tasks for the day — no other module or data is accessible.

### What It Shows

- Their assigned tasks for today
- Per-task: Product name, target quantity, completed quantity, status
- **Start / Stop work session controls** — workers tap Start when they begin a task and Stop when they pause or complete it
- Session history — how much time was spent on each task today

### How Sessions Work

When a worker clicks **Start Task**:
1. A `TaskSession` record is created with `start_time = now()`.
2. The task status moves to `In Progress`.

When a worker clicks **Stop / Complete Task**:
1. The `TaskSession` record is closed with `end_time = now()`.
2. Duration is computed.
3. Completed quantity is recorded.
4. The system checks whether the task was completed within the SLA window.

Sessions allow precise time tracking per task, enabling SLA monitoring and productivity reporting.

---

## 9. Workers Management

**URL:** `/workers`
**Access:** Roles 1, 7, 10

### What It Shows

Full list of all production workers with their names, assigned department, and account status.

### Actions Available

| Action | Description |
|---|---|
| Create worker | Creates a `User` record with `role = 13` (Worker — Production) |
| Edit worker | Update name, department, or account details |
| View worker | See the worker's task history and productivity |

---

## 10. Key Database Tables

| Table | Purpose |
|---|---|
| `production_tasks` | Task assignments — worker, SKU, target qty, completed qty, status |
| `task_sessions` | Work session timestamps per task (start time, end time, duration) |
| `manufacturing_plan` | Planned production schedule entries |

---

## 11. Workflow Diagram

```mermaid
graph TD
    A[Pendency / Demand Signal] --> B[Create Manufacturing Plan]
    B --> C[Pull BOM from Product Master]
    C --> D[Verify Raw Material Stock]
    D --> E[Create Production Tasks]
    E --> F[Assign to Workers]
    F --> G[Worker sees task in Worker Dashboard]
    G --> H[Worker clicks Start]
    H --> I[Task Session begins - timer starts]
    I --> J[Worker completes production]
    J --> K[Worker clicks Complete]
    K --> L[Session ends - duration recorded]
    L --> M{SLA met?}
    M -->|Yes| N[Task Closed - Normal]
    M -->|No| O[SLA Breach flagged for Manager]
    N --> P[SKU Summary updated]
    O --> P
```

---

## 12. Sequence Diagram — Worker Task Flow

```mermaid
sequenceDiagram
    actor Worker
    participant UI as Worker Dashboard
    participant API as Flask API
    participant DB as PostgreSQL

    Worker->>UI: Opens /workers/workers_page
    UI->>API: GET /worker/productionTask/ (filtered by worker_id)
    API->>DB: Query tasks assigned to this worker for today
    DB-->>API: Tasks array
    API-->>UI: 200 OK
    UI-->>Worker: Shows today's tasks

    Worker->>UI: Clicks "Start Task" on a task
    UI->>API: PATCH /worker/productionTask/start/{id}
    API->>DB: UPDATE status='In Progress', create task_session
    DB-->>API: Success
    API-->>UI: 200 OK
    UI-->>Worker: Timer starts, task shows In Progress

    Note over Worker, DB: Worker produces units...

    Worker->>UI: Clicks "Complete Task" (enters completed qty)
    UI->>API: PATCH /worker/productionTask/complete/{id}
    API->>DB: Close task_session (end_time = now)
    API->>DB: UPDATE completed_qty, status='Completed'
    API->>API: Check SLA: duration vs target window
    DB-->>API: Success
    API-->>UI: 200 OK
    UI-->>Worker: Task marked complete
```

---

## 13. API Reference — Production & Workers

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/worker/productionTask/` | 1,2,3,4,5,7,10 | All production tasks |
| `POST` | `/worker/productionTask/` | 1,2,7 | Create production task |
| `PATCH` | `/worker/productionTask/start/{id}` | 13 (worker) | Start task session |
| `PATCH` | `/worker/productionTask/complete/{id}` | 13 (worker) | Complete task session |
| `GET` | `/worker/taskSessions/` | 1,2,7 | All task sessions |
| `GET` | `/worker/manufacturing-plan/` | 1,2,3,4,5,7,10 | All manufacturing plans |
| `POST` | `/worker/manufacturing-plan/` | 1,2,7 | Create manufacturing plan entry |
| `PATCH` | `/worker/manufacturing-plan/` | 1,2,7 | Edit manufacturing plan |
| `GET` | `/worker/production-sla/` | 1,2,7 | SLA metrics per task / worker |
| `GET` | `/user/worker-list` | 1,2,7,10 | All worker accounts |
| `POST` | `/user/create` (role=13) | 1,7 | Create worker account |
| `PATCH` | `/user/edit` | 1,7 | Edit worker account |
