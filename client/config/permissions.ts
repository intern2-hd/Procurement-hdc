import exp from "constants";
import {
  LucideIcon,
  ShoppingCart,
  Building,
  Package,
  LayoutDashboard,
  Users,
  Handshake,
  MapPin,
  FileText,
  Zap,
  Factory,
  User,
  Box,
  ClipboardCheck,
  Search,
  ShoppingBag,
  AlertCircle,
  Calendar,
  ShieldCheck,
  Calculator,
} from "lucide-react";

// ===================================
// TYPE DEFINITIONS
// ===================================
// By defining types, we ensure every configuration object has the correct shape.

type NavLink = {
  name: string;
  url: string;
  roles: number[];
};

type ActionCard = {
  title: string;
  description: string;
  url: string;
  icon: LucideIcon;
  roles: number[];
};

type AdminLink = {
  title: string;
  path: string;
  icon: LucideIcon;
  roles: number[];
};

type DashboardCard = {
  id: string;
  roles: number[];
};

// ===================================
// 1. NAVIGATION LINKS
// (From your Navigation component)
// ===================================

export const mainNavLinks: NavLink[] = [
  {
    name: "Procurement",
    url: "/procurement/prs",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Project-Mgmt",
    url: "/project-house/Tickets",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Products",
    url: "/product-master/products",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  { name: "Dashboard", url: "/dashboard", roles: [1, 2, 3, 5, 7, 10] },

  {
    name: "Production-mgmt",
    url: "/worker-task-master/production-task",
    roles: [1, 2, 3, 5, 7, 10, 4],
  },
  {
    name: "Warehouse",
    url: "/warehouse/manifest",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    name: "Worker-dashboard",
    url: "/workers/workers_page",
    roles: [13],
  },
  {
    name: "Issues",
    url: "/issues/list",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    name: "Planners",
    url: "/planners/bundle-skus",
    roles: [1, 2, 3, 5, 7, 10],
  },
  {
    name: "Security",
    url: "/security/dashboard",
    roles: [7, 12],
  },
  {
    name: "Gate-Entry",
    url: "/procurement/process",
    roles: [7, 12],
  },
  {
    name: "Daily Wager",
    url: "/security/daily-wager",
    roles: [7, 12],
  },
  {
    name: "Master-Template",
    url: "/master-template/margin-calculator",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
];

export const masterTemplateNavLinks: NavLink[] = [
  {
    name: "Margin-Calculator",
    url: "/master-template/margin-calculator",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "NPD-Task-Templates",
    url: "/master-template/npd-tasks",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
];

export const productNavLinks: NavLink[] = [
  {
    name: "Products",
    url: "/product-master/products",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "Products-Type",
    url: "/product-master/product-type",
    roles: [1, 2, 4, 7],
  },
  { name: "Categories", url: "/product-master/categories", roles: [1, 2, 4, 7] },

  {
    name: "Rm-Categories",
    url: "/product-master/rm-categories",
    roles: [1, 2, 4, 7],
  },
  { name: "Sizes", url: "/product-master/sizes", roles: [1, 2, 4, 7] },
  { name: "HSN", url: "/product-master/hsn", roles: [1, 2, 4, 7] },
  {
    name: "NPD Projects",
    url: "/product-master/npd-projects",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
];

export const projectNavLinks: NavLink[] = [
  {
    name: "Overview",
    url: "/project-house/overview",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Project-Section",
    url: "/project-house/Tickets",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Sub-Projects-Section",
    url: "/project-house/sub_project",
    roles: [1, 2, 3, 4, 5, 7],
  },
  {
    name: "Project-Review",
    url: "/project-house/project-review",
    roles: [1, 2, 3, 4, 5, 7],
  },
  {
    name: "Content-Ticket-Section",
    url: "/project-house/Social-Ticket",
    roles: [1, 2, 3, 4, 5, 7],
  },
  {
    name: "NPD-Tickets",
    url: "/project-house/npd-tickets",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Pendency-Orders",
    url: "/project-house/pendency",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Pendency-Dispatches",
    url: "/project-house/PendingDispatched",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Deadline-Dashboard",
    url: "/project-house/deadline-dashboard",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Commercial-Invoices",
    url: "/project/commercial-invoices",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
];

export const dashboardNavLinks: NavLink[] = [
  { name: "Overview", url: "/dashboard", roles: [1, 2, 3, 5, 7, 10] },
  { name: "Availability", url: "/dashboard/inventory", roles: [1, 2, 3, 7, 10, 5] },
  {
    name: "Profitability",
    url: "/dashboard/profitability",
    roles: [1, 2, 3, 7, 10],
  },
  { name: "Reliability", url: "/dashboard/reliability", roles: [1, 2, 3, 7, 10] },
  { name: "Combined", url: "/dashboard/combined", roles: [1, 2, 3, 7, 10] },
  { name: "Sales", url: "/dashboard/sales", roles: [1, 2, 3, 7, 10] },
  {
    name: "Procurement",
    url: "/dashboard/procurement",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Production_Sla",
    url: "/dashboard/production-sla",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
];

export const procurementNavLinks: NavLink[] = [
  {
    name: "Overview",
    url: "/procurement/overview",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Purchase Lists",
    url: "/procurement/purchase-list",
    roles: [1, 2, 4, 7, 10],
  },
  { name: "PRs", url: "/procurement/prs", roles: [1, 2, 3, 5, 4, 7, 9, 10] },
  { name: "RFQs", url: "/procurement/rfqs", roles: [1, 2, 7] },
  { name: "PO-REQs", url: "/procurement/mrs", roles: [1, 2, 7, 10] },
  {
    name: "PO",
    url: "/procurement/add-new-purchse-order",
    roles: [1, 2, 4, 7, 10],
  },
  { name: "Process", url: "/procurement/process", roles: [1, 2, 7, 12, 4] },

  { name: "Pay", url: "/procurement/pay", roles: [1, 2, 7, 10] },
  {
    name: "PO Tracker & Splits",
    url: "/procurement/po-timeline-monitor",
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    name: "Porter Tracker",
    url: "/procurement/porter-tracker",
    roles: [1, 2, 4, 7, 10],
  },
  {
    name: "Service Invoice Tracker",
    url: "/procurement/service-invoice-tracker",
    roles: [1, 2, 4, 7, 10],
  },
];

export const productionNavLinks: NavLink[] = [
  {
    name: "Production Tasks",
    url: "/worker-task-master/production-task",
    roles: [1, 2, 7, 10, 4],
  },
  {
    name: "Admin Dashboard",
    url: "/worker-task-master/production-dashboard",
    roles: [1, 7, 10, 4, 2],
  },
  {
    name: "Daily Display Board",
    url: "/worker-task-master/production-tv-view",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "SKU Summary",
    url: "/worker-task-master/production-sku-summary",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "Manufacturing Plan",
    url: "/worker-task-master/Prodcution_mfg_plan",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "Stock Adjustment Dashboard",
    url: "/worker-task-master/stock-adjustment-dashboard",
    roles: [1, 7],
  },
  {
    name: "Job Work Plan",
    url: "/worker-task-master/job-work-plan",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },

  {
    name: "Raw Issue Allocator",
    url: "/worker-task-master/RawIssueAllocator",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "Production Traceability Board",
    url: "/worker-task-master/mfg_dashboard_sku",
    roles: [1, 2, 3, 4, 5, 7, 10], 
  },
  {
    name: "Unallocated Skus",
    url: "/worker-task-master/Unallocated_Skus_list",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "Tally Voucher Dashboard",
    url: "/worker_page/tally-dashboard",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  
  {
    name: "Job Work Tally Dashboard",
    url: "/worker_page/job-work-tally-dashboard",
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    name: "RM Cycle Count",
    url: "/worker-task-master/rm-cycle-count",
    roles: [1, 2, 3, 4, 5, 7, 10],
  }
];

export const warehouseNavLinks: NavLink[] = [
  {
    name: "Manifest",
    url: "/warehouse/manifest",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    name: "QC & Pack",
    url: "/warehouse/qc-pack",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11], // Adjust roles (e.g., 11 for Warehouse Op)
  },
  {
    name: "Enquiry",
    url: "/warehouse/enquiry",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    name: "Cycle Count",
    url: "/warehouse/cycle-count",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
 
  {
    name: "Task Management",
    url: "/warehouse/task-management",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
];

export const issueNavLinks: NavLink[] = [
  {
    name: "Overview",
    url: "/issues/overview",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    name: "Issues List",
    url: "/issues/list",
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
];

export const plannersNavLinks: NavLink[] = [
  {
    name: "Bundle SKUs",
    url: "/planners/bundle-skus",
    roles: [1, 2, 3, 5, 7, 10],
  },
  {
    name: "Hero SKUs",
    url: "/planners/hero-skus",
    roles: [1, 2, 3, 5, 7, 10],
  },
];

// ===================================
// 2. HOME PAGE CARDS
// (From your HomePage component)
// ===================================

export const mainActionCards: ActionCard[] = [
  {
    title: "Procurement",
    description: "Manage purchase requests",
    url: "/procurement/prs",
    icon: ShoppingCart,
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    title: "Project Management",
    description: "Raise a Ticket for Production and Packaging workflows",
    url: "/project-house/Tickets",
    icon: Building,
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
  {
    title: "Products",
    description: "Product catalog management",
    url: "/product-master/products",
    icon: Package,
    roles: [1, 2, 3, 4, 5, 7, 10],
  },
  {
    title: "Dashboard",
    description: "View key metrics and reports",
    url: "/dashboard",
    icon: LayoutDashboard,
    roles: [1, 2, 3, 5, 7, 10],
  },
  {
    title: "Production",
    description:
      "Manage worker allocation, production tasks, and progress tracking",
    url: "/worker-task-master/production-task",
    icon: Factory,
    roles: [1, 2, 3, 5, 7, 10],
  },
  {
    title: "Warehouse Management",
    description: "Handle QC, Packing, Manifests, and Order Enquiry",
    url: "/warehouse/manifest", // Default entry point
    icon: Box,
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    title: "Task DashBoard",
    description: "View Your Task Progress and Performance Metrics",
    url: "/workers/workers_page",
    icon: ClipboardCheck,
    roles: [13],
  },
  {
    title: "Support Issues",
    description: "System bugs, product issues, and SLA tracking",
    url: "/issues/list",
    icon: AlertCircle,
    roles: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11],
  },
  {
    title: "Planners",
    description: "Smart production and dispatch planning",
    url: "/planners/bundle-skus",
    icon: Calendar,
    roles: [1, 2, 3, 5, 7, 10],
  },
  {
    title: "Security Gate",
    description: "Verify dispatch OTPs for outgoing vehicles.",
    url: "/security/dashboard",
    icon: ShieldCheck,
    roles: [7, 12],
  },
  {
    title: "Daily Wager",
    description: "Keep track of clock in and clock out of daily workers.",
    url: "/security/daily-wager",
    icon: Calendar,
    roles: [7, 12],
  },
  {
    title: "Master Templates",
    description: "Configure calculation templates for channel margins, vendor costing, and retail pricing",
    url: "/master-template/margin-calculator",
    icon: Calculator,
    roles: [1, 2, 3, 4, 5, 7, 9, 10],
  },
];

export const updateDataLinks: AdminLink[] = [
  { title: "Users", path: "/users", icon: Users, roles: [1, 7] },
  {
    title: "Vendors",
    path: "/users?tab=vendors",
    icon: Handshake,
    roles: [1, 7, 10],
  },
  {
    title: "Workers",
    path: "/workers",
    icon: Users,
    roles: [1, 7, 10],
  },
  {
    title: "MR Department",
    path: "/procurement/departments",
    icon: Building,
    roles: [1, 7],
  },
  { title: "MR Type", path: "/procurement/types", icon: FileText, roles: [1, 7] },
  { title: "MR Reason", path: "/procurement/reasons", icon: Zap, roles: [1, 7] },
  {
    title: "MR Location",
    path: "/procurement/locations",
    icon: MapPin,
    roles: [1, 7],
  },
];

// ===================================
// 3. DASHBOARD OVERVIEW PAGE CARDS
// (From your DashboardOverviewPage component)
// ===================================

export const dashboardCardsConfig: DashboardCard[] = [
  { id: "inventory", roles: [1, 2, 3, 7, 10] },
  { id: "convertability", roles: [1, 2, 3, 5, 7, 10] },
  { id: "profitability", roles: [1, 2, 3, 7, 10] },
  { id: "reliability", roles: [1, 2, 3, 7, 10] },
];
