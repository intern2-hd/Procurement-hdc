# Hero Planning - Phase 2 Implementation Plan

## Goal Description

With the database schema successfully updated to support `HeroSKUPlan`, `HeroSKUPlanItem`, `HeroSKUPlanDocument`, and `HeroSKUAllocationLog`, the next phase is to integrate these models into the API endpoints and Frontend UI.

The goal is to provide a seamless, beautiful, theme-aware UI that supports:

1. **Target Setup & Tracking**: Setting targets per month (existing) and showing read-only allocation logs after plans are made.
2. **Production Planning**: Merging multiple locked target months into a consolidated plan (e.g., "JUN_JULY_AUG_2026"), editing quantities, and raising PRs/Tickets for the entire plan.
3. **Unallocated Tracking**: A new tab where inwards (received stock) from those PRs/Tickets are tracked and allocated back to the specific months and channels.

## User Review Required

> [!IMPORTANT]
>
> 1. In `page.tsx` (the main Hero SKUs page), we currently just show the Targets grid. I will wrap this in a **Tabs UI** (`Targets`, `Planning`, `Unallocated`) to cleanly separate the workflows.
> 2. For the "merge months" requirement: In the Planning tab, you'll be able to select multiple unlocked months (e.g., June, July). Clicking "Generate Plan" will create a `HeroSKUPlan` row named "JUN_JULY_2026", and child items in `HeroSKUPlanItem`. Is this naming convention what you're looking for?

## Proposed Changes

### Backend APIs (`server/core/apis/planner/hero_planner.py`)

#### [MODIFY] [hero_planner.py](file:///c:/Users/shiva/Desktop/HairDrama-Internal/server/core/apis/planner/hero_planner.py)

- Refactor `/planning/lock` to create a `HeroSKUPlan` container and `HeroSKUPlanItem` children, rather than using the old schema structure.
- Refactor `/planning/locked` and `/planning/locked-data` to group by the new `HeroSKUPlan` ID and return document linkages.
- Add endpoints for **raising documents** (`POST /planning/raise-pr`, `POST /planning/raise-ticket`), which will generate the PR/Ticket and map it in `HeroSKUPlanDocument`.
- Add endpoint `GET /planning/unallocated` to fetch PRs/Tickets linked to `HeroSKUPlanDocument` that have inward quantities (GRN/QC Pass), calculating the unallocated balance.
- Add endpoint `POST /planning/allocate` to distribute the unallocated stock to specific channels/months and insert into `HeroSKUAllocationLog`.

### Frontend UI

#### [MODIFY] [page.tsx](file:///c:/Users/shiva/Desktop/HairDrama-Internal/client/app/planners/hero-skus/page.tsx)

- Implement a Tabs component (`Target Setup`, `Planning`, `Unallocated`).
- Keep the current grid for `Target Setup`, but add a "Read-Only View" (Track Targets vs Allocated) logic at the bottom or inline when a month is locked and planned.

#### [MODIFY] [HeroPlanningTab.tsx](file:///c:/Users/shiva/Desktop/HairDrama-Internal/client/components/planners/HeroPlanningTab.tsx)

- Redesign the month selector to allow selecting multiple "Available" months to merge.
- Generate the "Plan Name" automatically (e.g. JUN_JULY_2026).
- Use dynamic styling (glassmorphism, clean micro-animations, dark/light theme support) for the editable planning grid.
- Move "Raise PR / Ticket" to the **Plan level** (Header or footer of the plan block), rather than row-level.

#### [NEW] [HeroUnallocatedTab.tsx](file:///c:/Users/shiva/Desktop/HairDrama-Internal/client/components/planners/HeroUnallocatedTab.tsx)

- A highly polished table showing all documents (PRs, Tickets) raised for Hero Plans.
- Shows: Total Ordered, Total Received (Inwarded), Already Allocated, and **Balance Unallocated**.
- Provide a slide-out panel (Sheet) or Dialog for the user to distribute the "Balance Unallocated" back into the specific Month & Channel targets.

#### [MODIFY] [heroPlannerService.ts](file:///c:/Users/shiva/Desktop/HairDrama-Internal/client/middleware/services/planner/heroPlannerService.ts)

- Add new interfaces and API calls for `HeroSKUPlan`, documents, unallocated stock, and allocation actions.

## Verification Plan

### Manual Verification

- Load the UI and verify that the Tab structure looks modern and cohesive with both light and dark themes.
- Select two months in the Planning tab, generate a plan, and verify it merges the quantities.
- Raise a PR at the plan level and verify it maps correctly to the plan ID.
- Check the Unallocated tab to ensure the PR appears. Mock an inward and test the allocation logic.
