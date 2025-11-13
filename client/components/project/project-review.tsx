"use client";

import React, { useMemo, useState, useEffect, useCallback } from "react";
import {
    Eye,
    CheckCircle,
    Clock,
    AlertCircle,
    Folder,
    ChevronDown,
    ChevronUp,
    BarChart3,
    RotateCcw,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip"
import { TooltipPortal } from "@radix-ui/react-tooltip";
import { ProductsService } from "@/middleware";

// NOTE: Assuming Product type is defined in a separate file or can be mocked if not strictly needed for this file.
interface Product {
    id: number;
    sku: string;
    image_url: string;
    available_stock: number;
    // Add other necessary Product properties if known
}

// ---------------- Type Definitions ----------------
// Interface adjusted to include assigned_department
interface TicketBifurcation {
    project_id: number;
    project_name: string;
    owner_id: number;
    status: string;
    deadline_date: string;
    created_at: string;
    updated_at: string;
    skus: SkuDetail[];
    // Added department here (assuming it exists on the ticket object)
    assigned_department: string; 
    sub_tickets?: TicketBifurcation[]; // Assuming sub_tickets structure is recursive/similar
}

interface SkuDetail {
    sku_id: number;
    sku: string;
    qty: number;
    completion_qty: number;
    uom: string | null;
    available_stock?: number;
}

interface User {
    id: number;
    email: string;
    name: string;
}

interface ProjectReviewProps {
    tickets: TicketBifurcation[];
    allUsers: User[];
    allskus: Product[];
    onRefresh: () => void;
}

// ---------------- Helpers ----------------


const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "N/A";
  try {
    return new Date(dateString).toLocaleDateString("en-GB");
  } catch {
    return dateString;
  }
};
const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
        case "completed":
            return "bg-green-600";
        case "in-progress":
            return "bg-blue-600";
        case "new":
            return "bg-gray-400";
        case "raised":
            return "bg-yellow-600";
        case "cancelled":
            return "bg-red-700"; // Added color for Cancelled
        default:
            return "bg-gray-500";
    }
};

const calculateProgress = (skus: SkuDetail[]): number => {
    if (!skus || skus.length === 0) return 0;
    const totalQty = skus.reduce((sum, sku) => sum + (sku.qty || 0), 0);
    const completedQty = skus.reduce(
        (sum, sku) => sum + (sku.completion_qty || 0),
        0
    );
    if (totalQty === 0) return completedQty > 0 ? 100 : 0;
    return Math.min(100, Math.round((completedQty / totalQty) * 100));
};

const calculateRatioProgress = (qty: number, completion_qty: number): number => {
    if (qty === 0) return completion_qty > 0 ? 100 : 0;
    return Math.min(100, Math.round((completion_qty / qty) * 100));
};

// **Helper to extract email prefix**
const getEmailPrefix = (email: string): string => {
    const parts = email.split("@");
    return parts.length > 0 ? parts[0] : email;
};

// **Available statuses for the filter**
const STATUS_OPTIONS = ["Default", "New", "In-Progress", "Completed", "Cancelled", ];

// ---------------- Small Components ----------------
const ProgressCircle = ({
    completed,
    total,
    isOverdue,
    availableStock, // 💡 NEW PROP
}: {
    completed: number;
    total: number;
    isOverdue: boolean;
    availableStock: number; // 💡 NEW TYPE
}) => {
    const percentage = calculateRatioProgress(total, completed);
    
    // 💡 CUSTOM COLOR LOGIC: Prioritize Overdue (Red)
    let color = "#10B981"; // Default Green (Tailwind green-500)
    
    if (isOverdue && percentage < 100) {
        color = "#EF4444"; // Force Red for Overdue and Incomplete
    } else if (percentage >= 100) {
        color = "#10B981"; // Green (Completed)
    } else if (percentage >= 75) {
        color = "#3B82F6"; // Blue (High Progress)
    } else if (percentage >= 25) {
        color = "#F59E0B"; // Amber (Medium Progress)
    } else {
        color = "#0c0808ff"; // Default to a dark color for very low/zero progress
    }

    // Text color logic updated to include overdue check
    const centerTextColor = isOverdue && percentage < 100
        ? "text-red-700 dark:text-red-400"
        : percentage === 100
        ? "text-green-700 dark:text-green-400"
        : percentage > 0
        ? "text-blue-700 dark:text-blue-400"
        : "text-gray-700 dark:text-gray-400";


    return (
        // 💡 WRAPPER: Added a flex container to stack the circle and the stock text
        <div className="flex flex-col items-center justify-center">
            <div
                className="relative w-16 h-16 rounded-full flex items-center justify-center"
                style={{
                    background: `conic-gradient(${color} ${percentage}%, #E5E7EB ${percentage}%)`,
                }}
            >
                <div className="absolute w-14 h-14 bg-white dark:bg-gray-800 rounded-full flex items-center justify-center border border-gray-200 dark:border-gray-700">
                    <span className={`font-semibold text-xs ${centerTextColor}`}>
                        {completed}/{total}
                    </span>
                </div>
            </div>
            
            {/* 💡 NEW: Display Available Stock */}
            <div className="mt-1 text-xs text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
                Stock: <span className="text-gray-800 dark:text-gray-200">{availableStock ?? 0}</span>
            </div>
        </div>
    );
};

const StatCard = ({ title, value, icon: Icon, color, subtext }: any) => (
    <motion.div
        whileHover={{ scale: 1.03 }}
        className={`p-5 bg-white dark:bg-gray-800 border-t-4 ${color} rounded-xl shadow-md transition-all duration-300`}
    >
        <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-full bg-opacity-10 text-gray-700 dark:text-gray-300">
                <Icon className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">
                {title}
            </h3>
        </div>
        <div className="text-3xl font-bold text-gray-800 dark:text-white">
            {value}
        </div>
        {subtext && (
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {subtext}
            </div>
        )}
    </motion.div>
);

const Button = ({ children, onClick, title }: any) => (
    <button
        onClick={onClick}
        title={title}
        className="p-2 rounded-full text-gray-600 dark:text-gray-300 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-700 transition"
    >
        {children}
    </button>
);

const Badge = ({ children, color }: any) => (
    <span
        className={`px-3 py-1 text-xs font-semibold rounded-full text-white ${color}`}
    >
        {children}
    </span>
);

// ---------------- Main Component ----------------
export default function ProjectReview({
    tickets,
    allUsers,
    // allskus,
    onRefresh,
}: ProjectReviewProps) {
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [allSkus, setAllSkus] = useState<Product[]>([]);
    const [startDate, setStartDate] = useState<string>("");
    const [endDate, setEndDate] = useState<string>("");
    const [showMatrix, setShowMatrix] = useState<boolean>(true);
    const [selectedStatus, setSelectedStatus] = useState<string>("Default");
    const [selectedDepartment, setSelectedDepartment] = useState<string>("");


    useEffect(() => {
        const loadData = async () => {
          try {
            const [skus] = await Promise.all([ProductsService.getAllProducts()]);
            setAllSkus(skus);
          } catch (error) {
            console.error("Error loading SKUs", error);
          }
        };
        loadData();
      }, []);

    const handleViewTicket = useCallback((ticket: TicketBifurcation) => {
        const url = `/project-house/sub_project/${ticket.project_id}`;
        window.open(url, "_blank");
    }, []);

    const skuMap = useMemo(() => {
        return new Map(allSkus.map((s) => [s.id, s.sku]));
    }, [allSkus]);

    // 1. 🛠️ MODIFIED `userTickets` MEMO
    const userTickets = useMemo(() => {
        const isUserSelected = selectedUserId !== null;
        const isExplicitDepartmentSelected = selectedDepartment !== "" && selectedDepartment !== "All";
        const isTargetSelected = isUserSelected || isExplicitDepartmentSelected;

        // **Guard Clause Change**: Only filter if *either* user or department is selected.
        if (!isUserSelected && !isExplicitDepartmentSelected) {
            if(selectedDepartment === "") {
                return [];
             }
        }

        const startTimestamp = startDate ? new Date(startDate).getTime() : 0;
        const endTimestamp = endDate
            ? new Date(endDate).setHours(23, 59, 59, 999)
            : Infinity;

        let filtered: TicketBifurcation[] = [];

        // Function to check if a single ticket meets the filtering criteria
        const meetsCriteria = (t: TicketBifurcation): boolean => {
            
            // Filter 1: By User (Only apply IF a user is selected)
            if (isUserSelected) {
                if (t.owner_id !== selectedUserId) return false;
            }

            // Filter 2: By Department (Only apply IF a department is selected)
            if (isExplicitDepartmentSelected) {
                // NOTE: Using 't.assigned_department' based on the prop definition in your code
                if (t.assigned_department !== selectedDepartment) return false;
            }

            // Filter 3: By Date Range (using deadline_date)
            const deadlineTimestamp = new Date(t.deadline_date).getTime();
            const after = deadlineTimestamp >= startTimestamp;
            const before = deadlineTimestamp <= endTimestamp;
            if (!(after && before)) return false;

            // Filter 4: By Status
            if (selectedStatus === "Default") {
                const status = t.status.toLowerCase();
                // Show New, In-Progress, Raised by default
                return status === "new" || status === "in-progress" || status === "raised"; 
            } else {
                return t.status.toLowerCase() === selectedStatus.toLowerCase();
            }
        };

        // Recursive check for main tickets and sub-tickets
        const checkTicketAndSubs = (ticket: TicketBifurcation) => {
             // Check the ticket itself
            if (meetsCriteria(ticket)) {
                filtered.push(ticket);
            }

            // Check sub-tickets if they exist
            if (ticket.sub_tickets && ticket.sub_tickets.length > 0) {
                for (const subTicket of ticket.sub_tickets) {
                    // Important: Recursively call checkTicketAndSubs if you want nested filtering, 
                    // but since your type only shows one level, we stick to that for simplicity.
                    if (meetsCriteria(subTicket as TicketBifurcation)) {
                        filtered.push(subTicket as TicketBifurcation);
                    }
                }
            }
        };
        
        tickets.forEach(checkTicketAndSubs);


        // 2. SORTING: Sort by nearest deadline (ascending order)
        filtered.sort((a, b) => {
            const dateA = new Date(a.deadline_date).getTime();
            const dateB = new Date(b.deadline_date).getTime();
            return dateA - dateB;
        });

        // Use a Set to ensure unique projects only (if sub-tickets could repeat project_id)
        const uniqueTicketIds = new Set<number>();
        const uniqueFiltered = filtered.filter(t => {
            if (uniqueTicketIds.has(t.project_id)) {
                return false;
            }
            uniqueTicketIds.add(t.project_id);
            return true;
        });

        return uniqueFiltered;

    }, [selectedUserId, tickets, startDate, endDate, selectedStatus, selectedDepartment]);

    const selectedUser = allUsers.find((u) => u.id === selectedUserId);

    // 2. 🎯 NEW `displayTarget` MEMO for dynamic title/visibility
    const displayTarget = useMemo(() => {
        const isUserSelected = selectedUserId !== null;
        // 🟢 NEW LOGIC: Department is considered selected only if it is NOT the placeholder ("")
        const isDepartmentSelected = selectedDepartment !== "";

        if (isUserSelected && selectedDepartment !== "" && selectedDepartment !== "All") {
            return {
                title: `${selectedUser?.name} (${selectedDepartment} Dept.)`,
                subtext: `Metrics for this Assignee within the ${selectedDepartment} Department.`,
                isTargetSelected: true,
            };
        } else if (isUserSelected) {
            return {
                title: selectedUser?.name || "Selected Assignee",
                subtext: `Metrics for all tickets assigned to this user across all departments.`,
                isTargetSelected: true,
            };
        } else if (selectedDepartment === "All") {
             return {
                title: "All Departments Review",
                subtext: `Metrics for all tickets across the entire organization.`,
                isTargetSelected: true,
            };
        } else if (selectedDepartment !== "") { // Explicit Department selected
            return {
                title: `${selectedDepartment} Department`,
                subtext: `Metrics for all tickets assigned to the ${selectedDepartment} department, regardless of assignee.`,
                isTargetSelected: true,
            };
        }
        
        // Default (Placeholder "" is selected and no user is selected)
        return {
            title: "Performance Review Dashboard",
            subtext: "Please select an **Assignee** or a **Department** to view metrics.",
            isTargetSelected: false,
        };
        
    }, [selectedUserId, selectedDepartment, allUsers, selectedUser]);



    const stats = useMemo(() => {
        const now = new Date().getTime();

        return userTickets.reduce(
            (a, t) => {
                a.total++;
                const s = t.status.toLowerCase();
                if (s === "completed") a.completed++;
                else if (s === "in-progress") a.inProgress++;

                const deadlineTimestamp = new Date(t.deadline_date).getTime();
                if (s !== "completed" && deadlineTimestamp < now) a.overdue++;
                return a;
            },
            { completed: 0, inProgress: 0, overdue: 0, total: 0 }
        );
    }, [userTickets]);

    const skuProgressMatrix = useMemo(() => {
        const uniqueSkus = new Map<number, SkuDetail>();
        userTickets.forEach((t) =>
            t.skus.forEach((sku) => {
                if (!uniqueSkus.has(sku.sku_id)) {
                  const productDetails = allSkus.find(p => p.id === sku.sku_id);
                    uniqueSkus.set(sku.sku_id, {
                        ...sku,
                        sku: skuMap.get(sku.sku_id) || productDetails?.name || sku.sku,
                    // 💡 NEW: Add available_stock from product details
                    available_stock: productDetails?.available_stock || 0,
                    });
                }
            })
        );
        
        const skusAsRows = Array.from(uniqueSkus.values());

        const matrixData = skusAsRows.map((skuRow) => {
            const rowData: Record<number, { qty: number; completion_qty: number }> =
                {};
            userTickets.forEach((t) => {
                const s = t.skus.find((x) => x.sku_id === skuRow.sku_id);
                rowData[t.project_id] = s
                    ? { qty: s.qty, completion_qty: s.completion_qty }
                    : { qty: 0, completion_qty: 0 };
            });
            return { sku: skuRow, ticketProgress: rowData };
        });
        return { skusAsRows, matrixData };
    }, [userTickets, skuMap]);

    const resetFilters = () => {
        setSelectedUserId(null); 
        setSelectedDepartment(""); 
        setStartDate("");
        setEndDate("");
        setSelectedStatus("Default");
    };

    const departmentOptions = useMemo(() => {
        const departments = new Set<string>();
        // Helper to extract department from a single ticket
        const extractDept = (ticket: TicketBifurcation) => {
            if (ticket.assigned_department) {
                departments.add(ticket.assigned_department);
            }
        };

        tickets.forEach(mainTicket => {
            extractDept(mainTicket);
            if (mainTicket.sub_tickets) {
                mainTicket.sub_tickets.forEach(sub => extractDept(sub as TicketBifurcation));
            }
        });
        return ["All", ...Array.from(departments).sort()];
    }, [tickets]);
        const isPlaceholderActive = selectedDepartment === "";
    return (
        <div className="p-6 space-y-8 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-950 min-h-screen transition-colors duration-300">
            <h1 className="text-4xl font-bold text-gray-900 dark:text-white border-b pb-4">
                Assignee/Department Performance Review
            </h1>

            {/* Filters */}
            <div className="bg-white dark:bg-gray-800 p-5 rounded-xl shadow flex flex-wrap items-center gap-4 border dark:border-gray-700">
                <label className="font-semibold text-gray-700 dark:text-gray-300">
                    Select Assignee:
                </label>
                <select
                    value={selectedUserId || ""}
                    // Set to null if value is empty string, otherwise convert to number
                    onChange={(e) => setSelectedUserId(Number(e.target.value) || null)} 
                    className="border dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 p-2 rounded-md focus:ring-2 focus:ring-blue-500"
                >
                    <option value="">-- Select User --</option>
                    {allUsers.map((user) => (
                        <option key={user.id} value={user.id}>
                            {user.name} ({getEmailPrefix(user.email)})
                        </option>
                    ))}
                </select>
                
                {/* **STATUS FILTER** */}
                <label className="font-semibold text-gray-700 dark:text-gray-300">
                    Status:
                </label>
                <select
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    className="border dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 p-2 rounded-md focus:ring-2 focus:ring-blue-500"
                >
                    {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                            {status}
                        </option>
                    ))}
                </select>

                <label className="font-semibold text-gray-700 dark:text-gray-300">
                    Department:
                </label>
                <select
                    value={selectedDepartment}
                    onChange={(e) => setSelectedDepartment(e.target.value)}
                    className={`border dark:border-gray-800 dark:bg-gray-900 p-2 rounded-md focus:ring-2 focus:ring-blue-500
                        ${isPlaceholderActive ? 'text-gray-700' : 'text-gray-500 dark:text-gray-600'}`
                    }
                >
                    {/* 🟢 NEW: Placeholder Option */}
                    <option value="" disabled>
                        Select Department
                    </option>
                    
                    {departmentOptions.map((dept) => (
                        <option 
                            key={dept} 
                            value={dept}
                            className="text-gray-600 dark:text-gray-200"
                        >
                            {/* "All" is explicitly available for filtering all data */}
                            {dept}
                        </option>
                    ))}
                </select>
                
                {/* Date Filters */}
                <div className="flex flex-wrap items-center gap-3 ml-auto">
                    <label className="text-sm text-gray-600 dark:text-gray-400">
                        From:
                    </label>
                    <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="p-2 rounded-md border dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 text-sm"
                    />
                    <label className="text-sm text-gray-600 dark:text-gray-400">To:</label>
                    <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="p-2 rounded-md border dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 text-sm"
                    />
                    {(startDate || endDate || selectedStatus !== "Default" || selectedDepartment!=="All" || selectedUserId !== null) && (
                        <button
                            onClick={resetFilters}
                            className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-md text-sm hover:bg-gray-300 dark:hover:bg-gray-600 transition flex items-center gap-1"
                            title="Clear all filters, including User and Department"
                        >
                            <RotateCcw className="w-3 h-3" /> Reset All
                        </button>
                    )}
                </div>
            </div>

            {/* Metrics */}
            <AnimatePresence>
                {/* 3. 💡 MODIFIED: Check if ANY target is selected */}
                {displayTarget.isTargetSelected ? (
                    <motion.div
                        key={displayTarget.title}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3 }}
                    >
                        <h2 className="text-2xl font-semibold text-gray-800 dark:text-gray-200 mb-2">
                            Metrics for <span className="text-blue-600 dark:text-blue-400">{displayTarget.title}</span>
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{displayTarget.subtext}</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            <StatCard title="Total Projects" value={stats.total} color="border-blue-500" icon={Folder} />
                            <StatCard title="Completed" value={stats.completed} color="border-green-500" icon={CheckCircle} />
                            <StatCard title="In Progress" value={stats.inProgress} color="border-yellow-500" icon={Clock} />
                            <StatCard title="Overdue" value={stats.overdue} color="border-red-500" icon={AlertCircle} />
                        </div>

                        <div className="bg-white dark:bg-gray-800 mt-8 p-6 rounded-xl shadow border dark:border-gray-700">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
                                    Assigned Tickets ({userTickets.length})
                                </h3>
                                <button
                                    onClick={onRefresh}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm shadow transition"
                                >
                                    Refresh
                                </button>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="min-w-full border-collapse">
                                    <thead className="bg-gray-100 dark:bg-gray-700 sticky top-0">
                                        <tr>
                                            {[
                                                "ID",
                                                "Project",
                                                "Status",
                                                "Deadline", 
                                                "Progress",
                                                "Start_date",
                                                "Actions",
                                            ].map((header) => (
                                                <th
                                                    key={header}
                                                    className="px-4 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider"
                                                >
                                                    {header}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {userTickets.map((ticket) => {
                                            const progress = calculateProgress(ticket.skus);
                                            const isOverdue =
                                                new Date(ticket.deadline_date).getTime() < new Date().getTime() &&
                                                ticket.status.toLowerCase() !== "completed";

                                            const progressColor =
                                                progress >= 90
                                                    ? "bg-green-500"
                                                    : progress >= 50
                                                    ? "bg-blue-500"
                                                    : "bg-yellow-500";
                                            
                                            const rowColor = isOverdue ? "bg-red-50 dark:bg-red-950" : "";

                                            return (
                                                <motion.tr
                                                    key={ticket.project_id}
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.3 }}
                                                    whileHover={{
                                                        scale: 1.01,
                                                        backgroundColor: "rgba(243,244,246,0.3)",
                                                    }}
                                                    className={`transition-all duration-200 border-b dark:border-gray-700 last:border-none ${rowColor}`}
                                                >
                                                    <td className="px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-300">
                                                        {ticket.project_id}
                                                    </td>
                                                    <td className="px-4 py-3 text-sm text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer">
                                                        {ticket.project_name}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <Badge color={getStatusColor(ticket.status)}>
                                                            {ticket.status}
                                                        </Badge>
                                                    </td>
                                                    <td
                                                        className={`px-4 py-3 text-sm ${
                                                            isOverdue
                                                                ? "text-red-600 dark:text-red-400 font-medium"
                                                                : "text-gray-600 dark:text-gray-300"
                                                        }`}
                                                    >
                                                        {formatDate(ticket.deadline_date)}
                                                    </td>
                                                    <td className="px-4 py-3 w-56">
                                                        <div className="flex flex-col gap-1">
                                                            <div className="w-full bg-gray-200 dark:bg-gray-700 h-2.5 rounded-full overflow-hidden">
                                                                <motion.div
                                                                    className={`h-2.5 rounded-full ${progressColor}`}
                                                                    initial={{ width: 0 }}
                                                                    animate={{ width: `${progress}%` }}
                                                                    transition={{
                                                                        type: "spring",
                                                                        stiffness: 120,
                                                                        damping: 18,
                                                                    }}
                                                                />
                                                            </div>
                                                            <motion.span
                                                                className="text-xs text-gray-500 dark:text-gray-400 font-mono"
                                                                initial={{ opacity: 0 }}
                                                                animate={{ opacity: 1 }}
                                                                transition={{ delay: 0.1 }}
                                                            >
                                                                {progress}% complete
                                                            </motion.span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">
                                                        {formatDate(ticket.start_date)}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex gap-1">
                                                            <Button
                                                                title="View"
                                                                onClick={() => handleViewTicket(ticket)}
                                                            >
                                                                <Eye className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </motion.tr>
                                            );
                                        })}
                                    </tbody>
                                </table>

                                {userTickets.length === 0 && (
                                    <div className="text-center text-gray-500 dark:text-gray-400 py-10">
                                        No tickets found for the current selection and filters.
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Toggle SKU Matrix */}
                        <div className="flex justify-between items-center mt-10">
                            <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                                <BarChart3 className="h-5 w-5" /> SKU Progress Matrix
                            </h3>
                            <button
                                onClick={() => setShowMatrix((prev) => !prev)}
                                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg shadow transition"
                            >
                                {showMatrix ? (
                                    <>
                                        <ChevronUp className="w-4 h-4" /> Hide Matrix
                                    </>
                                ) : (
                                    <>
                                        <ChevronDown className="w-4 h-4" /> Show Matrix
                                    </>
                                )}
                            </button>
                        </div>

                        {/* SKU Matrix Section */}
                        <AnimatePresence>
                            {showMatrix && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.4 }}
                                    className="overflow-hidden"
                                >
                                    <div className="bg-white dark:bg-gray-800 mt-6 p-6 rounded-xl shadow border dark:border-gray-700">
                                        {skuProgressMatrix.matrixData.length === 0 ? (
                                            <div className="text-center text-gray-500 dark:text-gray-400 py-10">
                                                No SKU data available for these tickets.
                                            </div>
                                        ) : (
                                            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                                                <table className="w-full border-collapse table-fixed">
                                                    <thead className="bg-gray-100 dark:bg-gray-700 sticky top-0 z-10">
                                                        <tr>
                                                            <th className="sticky left-0 bg-gray-100 dark:bg-gray-700 px-4 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider w-[150px] z-30 shadow-md">
            SKU Name
        </th>

        {/* Stock - Starts where SKU Name ends (150px) */}
        <th className="sticky left-[150px] bg-gray-100 dark:bg-gray-700 px-4 py-2 text-center text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider w-[80px] z-30 shadow-md border-l dark:border-gray-600">
            Stock
        </th>

        {/* SKU Summary - Starts where Stock ends (150px + 80px = 230px) */}
        <th className="sticky left-[230px] bg-gray-100 dark:bg-gray-700 px-4 py-2 text-center text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider w-[130px] z-30 shadow-md border-l dark:border-gray-600">
            SKU Summary
        </th>

                                                            {userTickets.map((ticket) => {
                                                                // Calculate overdue status for styling the header
                                                                const now = new Date().getTime(); 
                                                                const deadlineTime = new Date(ticket.deadline_date).getTime();
                                                                
                                                                const owner_name = allUsers.find(u=>u.id===ticket.owner_id)?.email?.split("@")[0] || "N/A";
                                                                const isTicketOverdue =
                                                                    deadlineTime < now && 
                                                                    ticket.status.toLowerCase() !== "completed";

                                                                const deadlineText = new Date(ticket.deadline_date).toLocaleDateString();
                                                                  const startText = ticket.start_date ? new Date(ticket.start_date).toLocaleDateString() : "-";
  const completionText = ticket.completion_date ? new Date(ticket.completion_date).toLocaleDateString() : "-";
                                                                return (
                                                                    <th
      key={ticket.project_id}
      className={`px-4 py-2 text-center text-xs font-semibold uppercase tracking-wider w-[150px] ${
        isTicketOverdue
          ? 'text-red-600 dark:text-red-400 font-bold ' 
          : 'text-gray-600 dark:text-gray-300'
      }`}
    >

      {/* OWNER NAME instead of project name */}
      <span className="truncate block max-w-full" title={owner_name}>
        {owner_name}
      </span>

      <span className="font-semibold text-[10px] block text-blue-600 dark:text-blue-300 truncate">
  {ticket.project_name}
</span>

      {/* start date */}
      <span className="font-normal text-[10px] block">
        Start: {startText}
      </span>

      {/* deadline */}
      <span className="font-normal text-[10px] block">
        Deadline: {deadlineText}
      </span>

      {/* completion date */}
      <span className="font-normal text-[10px] block">
        End date: {completionText}
      </span>

    </th>
                                                                );
                                                            })}
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {skuProgressMatrix.matrixData.map((row) => {
                                                            // 💡 1. Find the full product object to get the image URL
                                                            const productDetails = allSkus.find(s => s.id === row.sku.sku_id); 
                                                            const imageUrl = productDetails?.image_url;
                                                            const hasImage = !!imageUrl;

                                                            const { totalQty, totalCompletionQty } = Object.values(row.ticketProgress).reduce(
            (acc, progress) => {
                acc.totalQty += progress.qty;
                acc.totalCompletionQty += progress.completion_qty;
                return acc;
            },
            { totalQty: 0, totalCompletionQty: 0 }
        );

                                                            return (
                                                                <tr
                                                                    key={row.sku.sku_id}
                                                                    className="border-b dark:border-gray-700 last:border-none hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                                                                >
                                                                    {/* 💡 MODIFIED: SKU Name Table Cell with Image */}
                                                                    <td className="sticky left-0 bg-white dark:bg-gray-800 px-4 py-3 w-[180px] z-10 shadow-sm">
                                                                        <div className="flex items-center gap-3">

                                                                            <TooltipProvider>
                                                                                {hasImage ? (
                                                                                    <Tooltip>
                                                                                        <TooltipTrigger asChild>
                                                                                            <div className="relative">
                                                                                                <img
                                                                                                    src={imageUrl}
                                                                                                    alt={row.sku.sku}
                                                                                                    className="w-16 h-16 rounded-xl object-cover border dark:border-gray-600 cursor-zoom-in shadow-sm"
                                                                                                />
                                                                                            </div>
                                                                                        </TooltipTrigger>
                                                                                        <TooltipPortal>
                <TooltipContent 
                    side="right" 
                    className="p-1 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-md shadow-xl"
                >
                    <img
                        src={imageUrl}
                        alt={row.sku.sku}
                        className="w-[350px] h-auto rounded object-contain"
                    />
                </TooltipContent>
            </TooltipPortal>
                                                                                    </Tooltip>
                                                                                ) : (
                                                                                    <div className="w-14 h-14 rounded-xl bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs border dark:border-gray-600">
                                                                                        <Folder className="w-6 h-6" />
                                                                                    </div>
                                                                                )}
                                                                            </TooltipProvider>

                                                                            {/* SKU Text */}
                                                                            <span className="text-sm font-medium text-gray-800 dark:text-gray-200 leading-5 line-clamp-2 max-w-[100px]">
                                                                                {row.sku.sku}
                                                                            </span>
                                                                        </div>
                                                                    </td>
                                                                    

                                                                         <td className="sticky left-[150px] px-2 py-2 text-center w-[80px] bg-white dark:bg-gray-800 font-bold border-l dark:border-gray-600 z-20 shadow-sm">
  {row.sku.available_stock ?? 0}
</td>
<td className="sticky left-[230px] px-2 py-2 text-center w-[130px] bg-white dark:bg-gray-800 font-bold border-l dark:border-gray-600 z-20 shadow-sm">    {totalCompletionQty} / {totalQty}
</td>


                                                                    {userTickets.map((ticket) => {
                                                                        const progress = row.ticketProgress[ticket.project_id];

                                                                        const availableStock = row.sku.available_stock;
                                                                        
                                                                        // 💡 CALCULATE IS OVERDUE HERE for the SKU matrix
                                                                        const now = new Date().getTime(); 
                                                                        const deadlineTime = new Date(ticket.deadline_date).getTime();
                                                                        
                                                                        const isTicketOverdue =
                                                                            deadlineTime < now && 
                                                                            ticket.status.toLowerCase() !== "completed"; 

                                                                        return (
                                                                            <td key={ticket.project_id} className="px-2 py-2 text-center">
                                                                                {progress.qty > 0 ? (
                                                                                    <ProgressCircle
                                                                                        completed={progress.completion_qty}
                                                                                        total={progress.qty}
                                                                                        isOverdue={isTicketOverdue}
                                                                                        availableStock={availableStock}
                                                                                    />
                                                                                ) : (
                                                                                    <span className="text-gray-400">-</span>
                                                                                )}
                                                                            </td>
                                                                        );
                                                                    })}
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                ) : (
                    // 4. 💡 NEW: Message when no primary filter is selected
                    <div className="text-center bg-white dark:bg-gray-800 p-8 rounded-xl shadow border dark:border-gray-700 mt-8">
                        <p className="text-xl font-medium text-gray-600 dark:text-gray-300">
                            {displayTarget.title}
                        </p>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
                            {displayTarget.subtext}
                        </p>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}