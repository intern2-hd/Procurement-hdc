# Frontend Architecture

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The frontend is a **Next.js 15 application** using the App Router paradigm with TypeScript throughout. It is structured around a strict separation of concerns: pages handle routing and data orchestration, components handle rendering and interaction, services handle API communication, and stores handle global state.

The application is deployed on **Azure Container Apps** and communicates with the Flask backend over HTTPS. The API URL is embedded at image-build time. See [CI/CD deployment](14-CI-CD-Deployment-Guide.md) for environment-specific builds and [expiry/rotation](15-Expiry-and-Secret-Rotation.md) for operational credentials.

---

## 2. Directory Structure

```
client/
├── app/                              # All pages (Next.js App Router)
│   ├── page.tsx                      # Home page — module card grid
│   ├── layout.tsx                    # Root layout (theme, fonts, toaster)
│   ├── globals.css                   # Global CSS variables and Tailwind base
│   │
│   ├── auth/                         # Authentication pages
│   │   ├── login/
│   │   │   ├── page.tsx              # Standard login (email/pass + magic link + Entra SSO)
│   │   │   └── verify/
│   │   │       └── page.tsx          # Magic link verification handler
│   │   ├── vendor/
│   │   │   └── page.tsx              # Vendor phone + OTP login
│   │   └── microsoft/
│   │       └── callback/
│   │           └── page.tsx          # Microsoft Entra OAuth2 callback handler
│   │
│   ├── dashboard/                    # Analytics dashboards
│   │   ├── page.tsx                  # Overview (4 entry cards)
│   │   ├── combined/page.tsx         # Combined inventory + sales + vendor view
│   │   ├── inventory/page.tsx        # Availability / stock dashboard
│   │   ├── profitability/page.tsx    # ASP vs COP margin analysis
│   │   ├── reliability/page.tsx      # Vendor delivery reliability
│   │   ├── sales/page.tsx            # Sales by platform
│   │   └── procurement/page.tsx      # Procurement pipeline health
│   │
│   ├── procurement/                  # Procurement module
│   │   ├── overview/page.tsx         # SLA + bottleneck dashboard
│   │   ├── prs/page.tsx              # Purchase Requests
│   │   ├── rfqs/page.tsx             # Requests for Quotation
│   │   ├── mrs/page.tsx              # Material Requisitions / PO-REQs
│   │   ├── add-new-purchse-order/page.tsx  # Open Purchase Orders
│   │   ├── process/page.tsx          # Gate Entry / Inward Processing
│   │   ├── invoice/page.tsx          # Invoice management
│   │   ├── pay/page.tsx              # Payments
│   │   └── purchase-list/
│   │       ├── page.tsx              # Purchase Lists index
│   │       └── [id]/page.tsx         # List detail + Transactions Review
│   │
│   ├── product-master/               # Product catalog management
│   │   ├── products/page.tsx         # SKU list
│   │   ├── categories/page.tsx
│   │   ├── subcategories/page.tsx
│   │   ├── product-type/page.tsx
│   │   ├── brands/page.tsx
│   │   ├── fabrics/page.tsx
│   │   ├── sizes/page.tsx
│   │   ├── hsn/page.tsx
│   │   ├── rm-categories/page.tsx
│   │   └── raw-materials/page.tsx
│   │
│   ├── project-house/                # Project & ticket management
│   │   ├── overview/page.tsx
│   │   ├── Tickets/page.tsx
│   │   ├── Social-Ticket/page.tsx
│   │   ├── add-ticket/page.tsx
│   │   ├── add-social-ticket/page.tsx
│   │   ├── add-sub-ticket/page.tsx
│   │   ├── sub_project/page.tsx
│   │   ├── pendency/page.tsx
│   │   └── project-review/page.tsx
│   │
│   ├── worker-task-master/           # Production management (Admin/Manager)
│   │   ├── production-task/page.tsx
│   │   ├── production-dashboard/page.tsx
│   │   ├── production-tv-view/page.tsx
│   │   ├── production-sku-summary/page.tsx
│   │   └── Prodcution_mfg_plan/page.tsx
│   │
│   ├── warehouse/                    # Warehouse operations
│   │   ├── manifest/page.tsx
│   │   ├── qc-pack/page.tsx
│   │   ├── enquiry/page.tsx
│   │   └── pick/page.tsx
│   │
│   ├── workers/                      # Worker-facing pages
│   │   ├── page.tsx                  # Worker management (Admin/Dev)
│   │   └── workers_page/page.tsx     # Worker personal dashboard (Role 13)
│   │
│   ├── issues/                       # Issues tracker
│   │   ├── list/page.tsx
│   │   └── overview/page.tsx
│   │
│   ├── shop/                         # Public shopping page (no login)
│   │   └── [token]/page.tsx
│   │
│   └── users/                        # User management (Admin/Dev)
│       └── page.tsx
│
├── components/                       # Reusable React components
│   ├── ui/                           # Base UI primitives (shadcn/ui)
│   │   ├── button.tsx
│   │   ├── dialog.tsx
│   │   ├── table.tsx
│   │   ├── input.tsx
│   │   ├── combobox.tsx
│   │   ├── optimized-combobox.tsx    # Virtualized combobox for large lists
│   │   ├── date-picker.tsx
│   │   ├── badge.tsx
│   │   └── ... (30+ base components)
│   │
│   ├── auth/
│   │   ├── withAuth.tsx              # HOC — redirects unauthorized users
│   │   └── auth-provider.tsx         # Hydration-safe auth wrapper
│   │
│   ├── navigation.tsx                # Top navbar (role-aware, search, theme toggle)
│   ├── login-form.tsx                # Login form with all methods (incl. Entra button)
│   ├── users-page.tsx                # Users / Vendors / Access Requests tabs
│   │
│   ├── CombinedDashboardTable.tsx    # Combined dashboard data table
│   ├── InventoryDashboardTable.tsx   # Inventory dashboard table
│   │
│   ├── add-pr-form.tsx               # Purchase Request creation form
│   ├── edit-pr-form.tsx              # Purchase Request edit form
│   ├── add-mr-form.tsx               # Material Requisition creation (largest form)
│   ├── edit-mr-form.tsx              # Material Requisition edit form
│   ├── add-rfq-form.tsx              # RFQ creation form
│   │
│   ├── gate-entry-list.tsx           # Gate Entry list with tab filters
│   ├── gate_process_Bifurcation.tsx  # Gate Entry detail / QC processing panel
│   │
│   ├── amazonPrintLabel.tsx          # Amazon-format shipping label
│   ├── blinkitPrintLabelDialog.tsx   # Blinkit-format shipping label
│   ├── print-label-dialog.tsx        # Generic barcode label
│   │
│   ├── GapTicketCreatorModal.tsx     # Create an Issue from a warehouse discrepancy
│   ├── remarks-dialog.tsx            # Reusable remarks / notes dialog
│   └── ... (many more domain components)
│
├── config/
│   └── permissions.ts                # SINGLE SOURCE OF TRUTH for role-based nav
│
├── stores/                           # Zustand global state
│   ├── authStore.ts                  # User session: user object, token, login/logout
│   ├── searchStore.ts                # Global search term (cleared on navigation)
│   └── dropdownStore.ts              # Cached dropdown data (MR types, SKUs, etc.)
│
├── middleware/                       # API client layer
│   ├── core/                         # OpenAPI-generated internals
│   │   ├── request.ts                # Axios-based HTTP client with auth headers
│   │   └── ...
│   ├── models/                       # TypeScript interfaces for API response shapes
│   │   ├── Inventory.ts
│   │   ├── MRType.ts
│   │   └── ...
│   └── services/                     # Per-module API service classes
│       ├── UsersService.ts
│       ├── TokenService.ts
│       ├── UserRolesService.ts
│       ├── issueService.ts
│       ├── OrderSkuService.ts
│       ├── procurement/
│       │   ├── MRService.ts
│       │   ├── PRService.ts
│       │   ├── RFQService.ts
│       │   ├── GateEntryService.ts
│       │   ├── MRDepartmentService.ts
│       │   ├── MRTypeService.ts
│       │   ├── MRReasonService.ts
│       │   ├── MRLocationService.ts
│       │   └── PurchaseListService.ts
│       ├── product-master/
│       │   ├── ProductsService.ts
│       │   ├── ProductBrandsService.ts
│       │   ├── ProductCategoriesService.ts
│       │   ├── ProductSizesService.ts
│       │   ├── ProductFabricsService.ts
│       │   ├── HsnCodesService.ts
│       │   └── ProcurementTypesService.ts
│       ├── dashboard/
│       │   ├── dashboardService.ts
│       │   └── SalesServices.ts
│       └── project-house/
│           └── pendencyServices.ts
│
├── lib/
│   └── utils.ts                      # Shared helpers (cn(), formatCustomDate, etc.)
│
├── public/                           # Static assets
├── package.json
├── tailwind.config.ts
├── tsconfig.json
├── next.config.ts
└── Dockerfile
```

---

## 3. State Management

The frontend uses a three-layer state architecture with strict boundaries between each layer:

### Layer 1: Server State — TanStack React Query

All data that originates from the backend is managed by TanStack Query (React Query v5). This handles:
- Fetching and caching API responses
- Background refetching (stale-while-revalidate)
- Loading and error states for every API call
- Cache invalidation after mutations

**How it works in practice:**

```typescript
// Fetch MRs list with automatic caching
const { data, isLoading } = useQuery({
  queryKey: ['mrs'],
  queryFn: () => MRService.getAll(),
  staleTime: 5 * 60 * 1000  // 5 minutes
});

// Create an MR and automatically invalidate the list cache
const { mutate } = useMutation({
  mutationFn: MRService.create,
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['mrs'] });
  }
});
```

### Layer 2: Global Client State — Zustand

Lightweight client-side state that needs to be shared across multiple components is managed by Zustand. Three stores exist:

| Store | Contents | Persistence |
|---|---|---|
| `authStore` | `user` (id, email, role), `token`, loading state | `localStorage` (via Zustand persist) |
| `searchStore` | Global search term for current page | In-memory (cleared on navigation) |
| `dropdownStore` | Cached MR types, departments, reasons, locations, SKU lists | In-memory per session |

The `authStore` persists to `localStorage` so users do not lose their session on page refresh. On every page load, `validationToken()` is called to re-verify the stored token against the backend.

### Layer 3: Local State — React useState / useMemo

Used for purely local UI behaviors that do not need to be shared:
- Toggling dialogs, accordions, tabs
- Input field values before debounce
- Pagination state within a single component

---

## 4. Role-Based Access Control (Frontend)

### The Permissions Config

`config/permissions.ts` is the **single source of truth** for all frontend access control. It defines:
- Which navigation links appear for each role
- Which action buttons are visible for each role
- Which home page cards are shown for each role

This file is the only place where role-based visibility rules need to be changed.

### The withAuth HOC

Every protected page is wrapped in the `withAuth(Component, [allowedRoles])` higher-order component:

```typescript
export default withAuth(ProcurementPage, [1, 2, 3, 4, 5, 7, 9, 10]);
```

If the user's role is not in the allowed list, they are immediately redirected to `/auth/login` before any page content renders. This is a client-side check; the backend also enforces role access independently.

### Vendor-Specific Routing

Vendors (Role 6) receive special treatment throughout the frontend:
- The logo is non-clickable (no link home)
- Navigation is restricted to `/shop` and RFQ-related pages
- On logout, redirect goes to `/auth/vendor` instead of `/auth/login`

---

## 5. Navigation System

The `Navigation` component reads the current URL path and dynamically renders the appropriate sub-navigation bar:

| URL starts with | Sub-navigation shown |
|---|---|
| `/procurement` | PRs, RFQs, MRs, PO, Process, Invoice, Pay |
| `/project-house` | Overview, Tickets, Sub-Projects, Social, Pendency, Review |
| `/product-master` | Products, Categories, Brands, Fabrics, Sizes, HSN |
| `/dashboard` | Overview, Availability, Profitability, Reliability, Combined, Sales, Procurement |
| `/worker-task-master` | Production Tasks, Admin Dashboard, TV View, SKU Summary, Mfg Plan |
| `/warehouse` | Manifest, QC & Pack, Enquiry |
| `/issues` | Overview, Issues List |
| Everything else | Main module card grid |

---

## 6. Key Component Patterns

### OptimizedCombobox

The `OptimizedCombobox` component is used wherever a dropdown needs to display a large dataset (thousands of SKUs or vendors). It combines:
- **Radix UI Popover** for accessible dropdown behavior
- **cmdk** for keyboard-navigable command-palette-style search
- **TanStack Virtual** for windowed rendering — only ~10 items render in the DOM at a time even if the list contains 10,000 entries

This prevents DOM crashes on pages like Add MR Form where both the vendor list and the SKU list can each contain thousands of entries.

### add-mr-form.tsx (The Largest Form)

The MR creation form is the most complex component in the codebase. Key patterns used:

- **React Hook Form + useFieldArray** for dynamic arrays of SKU rows and extra charge rows
- **useEffect** watching `qty` and `rate` fields to auto-calculate `amount_before_tax`, `tax`, and `amount_after_tax`
- **useMemo** to compute the total MR value without recalculating on every keystroke
- **use-debounce** on individual row inputs to prevent the entire form from re-rendering while typing
- **Zod schema** with custom refinements (e.g., advance percentage cannot exceed 100%; total advance cannot exceed total PO value)

### withAuth HOC

```typescript
export function withAuth<T>(
  Component: React.ComponentType<T>,
  allowedRoles: number[]
) {
  return function AuthenticatedComponent(props: T) {
    const { user, token } = useAuthStore();
    const router = useRouter();

    useEffect(() => {
      if (!token || !allowedRoles.includes(user?.role)) {
        router.replace('/auth/login');
      }
    }, [token, user]);

    if (!token || !allowedRoles.includes(user?.role)) return null;
    return <Component {...props} />;
  };
}
```

---

## 7. API Service Layer

All API calls go through typed service classes in `middleware/services/`. Each service class wraps Axios calls with the correct endpoint, method, and type signature:

```typescript
// Example: MRService.ts
export class MRService {
  static async getAll(): Promise<MR[]> {
    return request({ method: 'GET', url: '/procurement/mr/' });
  }

  static async create(data: CreateMRPayload): Promise<MR> {
    return request({ method: 'POST', url: '/procurement/mr/', body: data });
  }
}
```

The `request()` core function in `middleware/core/request.ts` automatically injects the `Authorization: Bearer <token>` header from the Zustand `authStore` on every request.

This pattern means: if the backend URL or request shape changes, only the service file needs updating — no component code changes required.

---

## 8. Error Handling

| Error Type | How It's Handled |
|---|---|
| Invalid/expired JWT | `authStore.validationToken()` on every page load → `clearAuth()` → redirect to `/auth/login` |
| API 4xx/5xx errors | `sonner` toast notifications with user-friendly message |
| Form validation errors | `react-hook-form` + `zod` show inline red text before any API call is made |
| Network errors | Caught in the React Query `onError` callback → toast notification |
| Vendor routing | Role 6 users attempting to access internal pages → redirected to `/auth/vendor` |
