# NPD Task Templates, Channel Tagging & Excel Bulk Upload — User & Technical Guide

This guide documents how **NPD Task Templates**, **Channel-specific Tasks** (`Blinkit`, `Myntra-Sjit`, `Amazon-Fba`, `Hamleys-Stores`, `Swiggy`, etc.), **Excel Bulk Upload**, and **Ticket-to-Template Two-Way Syncing** work across the HairDrama ERP.

---

## 1. User Guide — Making Task Creation Fast & Simple

### A. Create & Manage Reusable Task Templates
Open **Master-Template → NPD-Task-Templates** (`/master-template/npd-tasks`):
1. Click **New Task Template** (or **Create from Excel**).
2. Set:
   - **Template Name**: e.g., `Blinkit Launch Checklist`, `Myntra SJIT Onboarding`, or `Winter Gift Set Core`.
   - **Channel Type**: `General`, `Blinkit`, `Swiggy`, `Amazon-Fba`, `Myntra-Sjit`, `Hamleys-Stores`, `Retails-Stores`, `Amazon-Exports`, `Broadway`, `Aza-Fashion`, `D2C`, etc.
   - **Collection**: Optional collection filter (e.g., `Winter collection 2026-27` or `All Collections`).
   - **Status**: Set to `Published` so teams can immediately apply it inside NPD Tickets.
3. Add task rows manually, click **+ Add 9 Core NPD Tasks**, or click **Upload Excel Rows** to import tasks in bulk:
   - **Task Details**: Deliverable / task title
   - **Department**: `Procurement`, `Production`, `Marketing`, `Creative`, or `General`
   - **Default Owner**: Specific user or `Auto by Dept Lead`
   - **Offset Days**: Relative days from ticket start / before ticket deadline (`+N days`)
   - **Channel / Collection Part**: Inherited from template or customized per row.

---

### B. Apply One or More Templates Inside an NPD Ticket
1. Open any NPD Ticket (`/project-house/npd-tickets/[id]`) → **Task Tracker** tab.
2. Click **Apply Template**.
3. Filter or search templates by **Channel** (e.g., `Blinkit` or `Myntra-Sjit`).
4. Review the checklist items (check/uncheck specific tasks as needed) and choose **Deadline Calculation**:
   - **From Today (+Offset Days)**: Sets target dates starting today + each task's offset days.
   - **Before Ticket Deadline**: Calculates backward from the ticket's due date.
   - **Use Fixed / Excel Dates**: Uses explicit `target_deadline` dates stored from Excel imports when present.
5. Click **Apply Tasks to Ticket**. You can apply multiple templates cleanly to the same ticket (duplicate task titles on the same channel are skipped automatically).

---

### C. Bulk Upload Tasks via Excel (`.xlsx` / `.csv`)
Click **Upload Excel** inside either **NPD Task Templates** (`/master-template/npd-tasks`) or **an NPD Ticket's Task Tracker**:
1. Click **Download Sample Excel** to get the pre-formatted sheet.
2. Fill in the columns:
   - `task_details` *(Required)* — Task title / deliverable
   - `task_department_type` — `Procurement`, `Production`, `Marketing`, `Creative`, or `General`
   - `assigned_task_owner` — User email or name (auto-matched against ERP users; any unmatched row can be picked inline from the preview dropdown)
   - `target_deadline` — Date (`YYYY-MM-DD`, `DD-MM-YYYY`, or Excel Date) **or** numeric days offset (e.g., `5` or `+5`)
   - `collection_part` — Collection or sub-collection label (e.g., `Winter collection 2026-27 - Packaging`)
   - `channel` — Optional (`General`, `Blinkit`, `Myntra-Sjit`, `Amazon-Fba`, etc.)
3. Upload the sheet, review the interactive preview table, and click **Import Tasks**.
   - Inside a ticket, you can also select **"Append to existing template"** or **"Create new template"** right before importing so your Excel upload becomes reusable immediately.

---

### D. Two-Way Sync: Add a New Ticket Task AND Enable It in the Template
When a user is working on an NPD ticket and adds a new task that future tickets will also need:
- **Method 1 (While Creating a New Task)**:
  1. Click **+ Add Task**.
  2. Enter `Task Details`, `Department`, `Owner`, `Target Deadline`, `Channel Type`, and `Collection / Part`.
  3. Check **"Also enable / save this new task into an NPD Task Template"**.
  4. Select the applied template (starred as `★ [Applied]`) or any template from the list.
  5. Click **Save & Assign Task** — the task is assigned on this ticket **and** automatically appended to the selected template for future tickets.
- **Method 2 (From Any Existing Task Row)**:
  1. Click the purple **Template icon** (`Layers`) under **Actions** on any task row in the Task Tracker table.
  2. Choose the template and click **Add to Template**.

---

## 2. Technical Architecture & Reference

### Database Changes (Migration `d4e5f6a7b8c9` → head)
- **Migration file**: [`d4e5f6a7b8c9_add_npd_task_templates_and_task_channel_cols.py`](file:///C:/Users/Utsav/HairDrama_internal/server/migrations/versions/d4e5f6a7b8c9_add_npd_task_templates_and_task_channel_cols.py)
- **`npd_task_templates`** ([`NPD_task_template.py`](file:///C:/Users/Utsav/HairDrama_internal/server/core/models/Project/NPD_task_template.py)):
  - Stores `id`, `name`, `channel`, `collection`, `description`, `status` (`Draft` | `Published` | `Archived`), `tasks` (JSON array), `is_active`, and audit columns.
- **`npd_tickets`** ([`NPD_ticket.py`](file:///C:/Users/Utsav/HairDrama_internal/server/core/models/Project/NPD_ticket.py)):
  - Added `applied_template_ids` (JSON list tracking templates applied to each ticket).
- **`npd_tasks`** ([`NPD_ticket.py`](file:///C:/Users/Utsav/HairDrama_internal/server/core/models/Project/NPD_ticket.py)):
  - Added `channel` (`String(100)`, indexed), `collection_part` (`String(255)`), and `template_id` (FK to `npd_task_templates.id`, `ON DELETE SET NULL`).

### Backend Endpoints
- **Templates API (`/project/npd-task-templates/...`)** ([`NPD_task_template.py`](file:///C:/Users/Utsav/HairDrama_internal/server/core/apis/project/NPD_task_template.py)):
  - `GET /meta` — Canonical ERP channels (`TICKET_CHANNELS`), collections, and internal users
  - `GET /all` — Filterable list of templates (`status`, `channel`, `collection`, `q`)
  - `POST /create`, `PUT /<id>`, `POST /<id>/duplicate`, `POST /<id>/add-task`, `DELETE /<id>`
- **Ticket Task Automation API (`/project/npd-ticket/...`)** ([`NPD_ticket.py`](file:///C:/Users/Utsav/HairDrama_internal/server/core/apis/project/NPD_ticket.py)):
  - `POST /tasks/<ticket_id>/apply-template` — Applies selected template tasks onto a ticket
  - `POST /tasks/<ticket_id>/bulk-create` — Imports parsed Excel task rows (+ optional save to new/existing template)
  - `POST /tasks/<ticket_id>/create` — Supports `channel`, `collection_part`, and `sync_to_template_id`
  - `PUT /tasks/<task_id>/update` — Supports updating `channel` and `collection_part`
  - `POST /tasks/<task_id>/add-to-template` — Enables an existing task inside a template

### Frontend Files
- **Permissions / Top Navigation**: [`client/config/permissions.ts`](file:///C:/Users/Utsav/HairDrama_internal/client/config/permissions.ts)
- **Template Service**: [`client/middleware/services/project-house/NpdTaskTemplateServices.ts`](file:///C:/Users/Utsav/HairDrama_internal/client/middleware/services/project-house/NpdTaskTemplateServices.ts)
- **Ticket Service Extensions**: [`client/middleware/services/project-house/NpdTicketServices.ts`](file:///C:/Users/Utsav/HairDrama_internal/client/middleware/services/project-house/NpdTicketServices.ts)
- **Master Templates Builder**: [`client/app/master-template/npd-tasks/page.tsx`](file:///C:/Users/Utsav/HairDrama_internal/client/app/master-template/npd-tasks/page.tsx)
- **Excel Bulk Import Modal**: [`client/components/project/NpdTaskExcelImportModal.tsx`](file:///C:/Users/Utsav/HairDrama_internal/client/components/project/NpdTaskExcelImportModal.tsx)
- **Apply Template Modal**: [`client/components/project/ApplyTaskTemplateModal.tsx`](file:///C:/Users/Utsav/HairDrama_internal/client/components/project/ApplyTaskTemplateModal.tsx)
- **Ticket Task Tracker Integration**: [`client/app/project-house/npd-tickets/[id]/page.tsx`](file:///C:/Users/Utsav/HairDrama_internal/client/app/project-house/npd-tickets/%5Bid%5D/page.tsx)
