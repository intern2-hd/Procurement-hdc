# PO Delivery & Payment Timeline Monitoring Dashboard
## Standard Operating Procedure (SOP) & 1-Page New Employee User Guide
**Brand:** Hair Drama Company (D2C Hair Accessories, Ahmedabad)  
**Primary Users:** Procurement Follow-up Executive (Daily Ops), Procurement Manager / Founder (Performance & Cashflow View)

---

### 1. Overview & Purpose
When a Purchase Order (PO) is generated, vendor delivery and payment milestones are initially committed. In reality, raw material delays, fabric dyeing, and factory capacity constraints frequently lead to vendor delays.

This dashboard empowers the **Procurement Follow-up Executive** to:
1. Identify delayed lines and lines due today before 9:30 AM IST.
2. Call the vendor and negotiate rescheduled lots.
3. **Split** a single delayed delivery into multiple dated parts (e.g., 500 pcs split into 300 pcs on 20-10-2026 and 200 pcs on 28-10-2026).
4. Preserve the original vendor-promised date so historical vendor slippage is transparent.
5. Track linked cashflow milestones and flag payments due before goods are physically received at the Ahmedabad warehouse.

---

### 2. Status Calculation Logic (Automatic)
Statuses are dynamically calculated by the system:
* **Pending:** `Today < Planned Dispatch Date` and 0 units dispatched.
* **Due Today:** `Planned Dispatch Date == Today` and not yet completed.
* **Delayed:** `Planned Dispatch Date < Today` and `Pending Qty > 0`. Shows delay badge with exact elapsed days.
* **In Transit:** Courier AWB entered or goods dispatched from vendor factory, pending arrival at warehouse.
* **Partially Received:** Physical goods partially arrived; remaining balance automatically stays pending.
* **Completed:** Total received quantity equals or exceeds promised quantity.

---

### 3. Step-by-Step Daily Workflow for Follow-up Executives

#### Step 1: 9:30 AM Morning Briefing
1. Open the dashboard at `/procurement/po-timeline-monitor`.
2. Click **"9:30 AM IST Briefing"** or inspect the **Control Tower**.
3. Review the top KPIs:
   - **Delayed Lines** (Red alert)
   - **Due Today** (Amber priority)
   - **Payments Next 7d** (Cashflow check)

#### Step 2: Clear the "Needs Action Today" Queue
1. The table at the top sorts all lines by highest delay days first.
2. For each line:
   - Call the vendor contact.
   - Inquire why the lot missed the promised dispatch date.
   - Agree on new firm dispatch dates.

#### Step 3: Splitting a Delayed Delivery (Core Feature)
1. Click **"Call & Split"** (or **"Split"** in the main tracker table).
2. The modal displays:
   - SKU, promised qty, and remaining pending qty.
3. Select the mandatory **Reason for Delay**:
   - `Raw material`, `Production delay`, `Quality issue`, `Transport`, `Vendor capacity`, or `Other`.
4. Enter the **Vendor Confirmation Contact** (e.g., `Rajesh Kumar, +91 98250 12345`).
5. Specify the parts:
   - Enter **Qty** + **New Dispatch Date** (`dd-mm-yyyy`) + **Remarks**.
   - Click **"Add Another Part"** if splitting into 3+ lots.
6. **Strict Validation Counter:**
   - Watch the live **"Remaining to Allocate"** counter.
   - The button unlocks **ONLY** when Remaining is exactly `0 pcs` and dates are in the future.
7. Click **"Confirm & Save Split"**.
   - The previous line is archived as `revised: true`.
   - Child parts (Part 1, Part 2, ...) are generated with complete lineage.
   - Audit logs and follow-up history are automatically stamped.

#### Step 4: Quick Actions on Active Parts
* **Log Follow-up:** Click the phone icon to log a progress note and set a `Next Follow-up Date`.
* **Mark Dispatched:** Click the truck icon when the vendor ships a lot. Enter dispatch qty and courier AWB (BlueDart, Delhivery, Porter).
* **Mark Received:** Click the check icon when goods arrive at the Ahmedabad godown. Enter received quantity. If only part arrived, the balance automatically stays pending!

---

### 4. Manager & Founder Mode
* Toggle the **Role Selector** to **"Manager / Founder (View)"** in the top navigation bar.
* Edit and split buttons are hidden.
* View macro metrics:
  - **Vendor Delay Distribution** chart.
  - **Weekly On-Time vs Delayed Trend**.
  - **Vendor Scorecard:** on-time dispatch %, average delay days, fill rate %, and split frequency.
  - **Payment Timeline Flags:** flags any milestone where `"Payment due but goods not received"`.

---

### 5. Data Validation & Quality Rules
* **Date Format:** Strictly `dd-mm-yyyy` everywhere. Ambiguous dates like `10/4/2026` or impossible dates like `31-09-2026` are automatically quarantined in the **"Data Issues"** panel.
* **Dispatch Overflows:** If entered dispatch quantity exceeds planned quantity, an alert is recorded in the quarantine panel.
* **Audit Trail:** Nothing is ever hard deleted. All reschedules and splits create timestamped entries with before/after state snapshots.

---

### 6. Technical Setup & Verification
1. **Backend Server:**
   ```bash
   cd server
   .venv\Scripts\python.exe -m flask --app core/server.py run --port=8000 --debug
   ```
2. **Frontend Client:**
   ```bash
   cd client
   npm run dev
   ```
3. **Run Split Logic Test Suite:**
   ```bash
   cd server
   .venv\Scripts\python.exe -m unittest tests/test_po_split_logic.py
   ```
4. **Seed Sample Data Anytime:**
   ```bash
   cd server
   .venv\Scripts\python.exe scripts/seed_po_delivery_monitoring.py
   ```
   Or click the **"Reset Data"** button in the dashboard UI header.
