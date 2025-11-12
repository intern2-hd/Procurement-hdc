// CommitmentDetailDialog.tsx
import React, { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"; 
// Assuming this is a shared utility
import { formatDateGlobal } from '../ui/GlobalDateFormat'; 

// --- Department Options ---
const departmentOptions = [
    { label: "Show All Departments", value: "All Departments" },
    { label: "WH-Inventory", value: "WH-Inventory" },
    { label: "WH-Packaging", value: "WH-Packaging" },
    { label: "Production", value: "Production" },
    { label: "Sales", value: "Sales" },
    { label: "Collection", value: "Collection" },
    { label: "Procurement", value: "procurement" },
];

// --- Interfaces ---
interface CommitmentDetail {
    ticket_id: number;
    parent_id: number | null; // Added parent_id for hierarchy
    project_name: string;
    owner_name: string;
    deadline: string; // ISO date string 'YYYY-MM-DD'
    remaining_commitment: number;
    requested_qty: number;
    completed_qty: number;
    assigned_department: string; 
}

interface FullCapacityData {
    net_available_capacity: number;
    available_stock: number;
    total_completed: number;
    total_requested: number;
}

interface CommitmentDetailDialogProps {
    open: boolean;
    onClose: () => void;
    skuName: string;
    fullCapacityData: FullCapacityData;
    // Data is the full, flat, unfiltered list of open commitments for the SKU
    data?: CommitmentDetail[]; 
}

// 💡 Define the type for the parent/child item used in displayCommitments
type DisplayCommitmentItem = CommitmentDetail & { isChild: boolean };


// --- Helper Component: Handles the expansion state for each parent row ---
interface ExpandedCommitmentRowProps {
    parent: DisplayCommitmentItem;
    children: DisplayCommitmentItem[];
    formatDateGlobal: (date: Date) => string;
}

const ExpandedCommitmentRow: React.FC<ExpandedCommitmentRowProps> = ({ 
    parent, 
    children, 
    formatDateGlobal 
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    
    // Check if the ticket is overdue
    const isOverdue = parent.deadline < format(new Date(), 'yyyy-MM-dd');

    return (
        <React.Fragment>
            {/* --- Parent Row (Clickable) --- */}
            <TableRow 
                onClick={() => children.length > 0 && setIsExpanded(!isExpanded)}
                className={`
                    ${children.length > 0 ? 'cursor-pointer hover:bg-gray-100/50 dark:hover:bg-gray-700/50' : ''} 
                    transition-colors 
                    ${isOverdue ? 'bg-red-50/50 dark:bg-red-900/10' : 'font-semibold'}
                `}
            >
                <TableCell className="font-mono text-xs flex items-center gap-2 w-[100px]">
                    {/* Expansion Icon */}
                    {children.length > 0 && (
                        <span className={`transition-transform duration-200 ${isExpanded ? 'rotate-90' : 'rotate-0'}`}>
                            ▶
                        </span>
                    )}
                    {parent.ticket_id}
                </TableCell>
                <TableCell className="font-medium">{parent.project_name}</TableCell>
                <TableCell>{parent.owner_name?.split("@")[0] || "N/A"}</TableCell>
                <TableCell>
                    {parent.deadline !== 'N/A' 
                        ? formatDateGlobal(new Date(parent.deadline)) 
                        : 'N/A'}
                </TableCell>
                <TableCell className="text-xs font-semibold">{parent.assigned_department || 'N/A'}</TableCell>
                <TableCell className="text-right">{parent.requested_qty}</TableCell>
                <TableCell className="text-right">{parent.completed_qty}</TableCell>
            </TableRow>

            {/* --- Child Rows (Conditional) --- */}
            {isExpanded && children.map((child) => (
                <TableRow 
                    key={child.ticket_id} 
                    className={`
                        bg-gray-50/50 dark:bg-gray-800/50 text-gray-600 dark:text-gray-400 
                        ${child.deadline < format(new Date(), 'yyyy-MM-dd') ? 'bg-red-100/50 dark:bg-red-900/20' : ''}
                    `}
                >
                    <TableCell className="font-mono text-xs w-[100px]" style={{ paddingLeft: '30px' }}>
                        ↳ {child.ticket_id}
                    </TableCell>
                    <TableCell className="font-medium">{child.project_name}</TableCell>
                    <TableCell>{child.owner_name?.split("@")[0] || "N/A"}</TableCell>
                    <TableCell>
                        {child.deadline !== 'N/A' 
                            ? formatDateGlobal(new Date(child.deadline)) 
                            : 'N/A'}
                    </TableCell>
                    <TableCell className="text-xs">{child.assigned_department || 'N/A'}</TableCell>
                    <TableCell className="text-right">{child.requested_qty}</TableCell>
                    <TableCell className="text-right">{child.completed_qty}</TableCell>
                </TableRow>
            ))}
        </React.Fragment>
    );
};


// --- Main Component ---
const CommitmentDetailDialog: React.FC<CommitmentDetailDialogProps> = ({
    open,
    onClose,
    skuName,
    fullCapacityData,
    data = [], // 💡 FIX: Default data to empty array
}) => {
    
    const [tableFilterDepartment, setTableFilterDepartment] = useState("All Departments");

    // Destructure static data from fullCapacityData
    const { 
        available_stock,
    } = fullCapacityData;

    // Helper function to render the capacity number with color
    const renderCapacity = (value: number) => {
        let className = 'text-gray-900 dark:text-gray-100';
        if (value < 0) {
            className = 'text-red-600 dark:text-red-400 font-bold';
        } else if (value > 0) {
            className = 'text-green-600 dark:text-green-400 font-bold';
        }
        return <span className={className}>{value}</span>;
    };


    // --- 1. Department Filtered Data Logic (Flat List) ---
    const filteredCommitments = useMemo(() => {
        if (tableFilterDepartment === "All Departments") {
            return data;
        }

        const normalizedFilter = tableFilterDepartment.toLowerCase().trim();

        return data.filter(item => {
            const itemDepartment = item.assigned_department ? item.assigned_department.toLowerCase().trim() : '';
            return itemDepartment === normalizedFilter;
        });
    }, [data, tableFilterDepartment]); 

    // --- 2. Grouping and Flattening Logic (Hierarchical List for display) ---
    const displayCommitments = useMemo(() => {
        
        const parentTickets: CommitmentDetail[] = [];
        const childMap = new Map<number, CommitmentDetail[]>();

        filteredCommitments.forEach(item => {
            if (item.parent_id === null || item.parent_id === undefined) {
                parentTickets.push(item);
            } else {
                const parentId = item.parent_id;
                if (!childMap.has(parentId)) {
                    childMap.set(parentId, []);
                }
                childMap.get(parentId)!.push(item);
            }
        });

        // The final display list isn't needed here, but we'll return the grouped structure 
        // to make it easier to map in the component body.
        return { parentTickets, childMap };

    }, [filteredCommitments]); 

    // --- 3. Summary Totals Logic (For Cards) ---
    const filteredTotals = useMemo(() => {
        const totalRequested = filteredCommitments.reduce((sum, item) => sum + item.requested_qty, 0);
        const totalCompleted = filteredCommitments.reduce((sum, item) => sum + item.completed_qty, 0);
        
        const netCommitment = totalRequested - totalCompleted;
        const netCapacity = available_stock - netCommitment;

        return {
            totalRequested,
            totalCompleted,
            netCapacity,
            totalRemaining: netCommitment
        };
    }, [filteredCommitments, available_stock]);


    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[1000px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-2xl">
                        Open Commitments for SKU: <span className="font-bold text-primary">{skuName}</span>
                    </DialogTitle>
                </DialogHeader>

                {/* --- Department Filter Dropdown --- */}
                <div className="flex items-center gap-2 py-2">
                    <label className="text-md text-gray-900 dark:text-gray-300 font-semibold">Filter View:</label>
                    <Select value={tableFilterDepartment} onValueChange={setTableFilterDepartment}>
                        <SelectTrigger className="w-[180px]">
                            <SelectValue placeholder="Filter by Department" />
                        </SelectTrigger>
                        <SelectContent>
                            {departmentOptions.map((dept) => (
                                <SelectItem key={dept.value} value={dept.value}>
                                    {dept.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {/* --- Summary Capacity Cards (Now Dynamic) --- */}
                <div className="grid grid-cols-4 gap-4 py-4 border-y">
                    <Card className="shadow-sm">
                        <CardHeader className="p-3">
                            <CardTitle className="text-sm font-medium">Available Stock (Global)</CardTitle>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-2xl font-bold">
                            {available_stock}
                        </CardContent>
                    </Card>

                    <Card className="shadow-sm">
                        <CardHeader className="p-3">
                            <CardTitle className="text-sm font-medium">Total Requested ({tableFilterDepartment})</CardTitle>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-2xl font-bold">
                            {filteredTotals.totalRequested}
                        </CardContent>
                    </Card>

                    <Card className="shadow-sm">
                        <CardHeader className="p-3">
                            <CardTitle className="text-sm font-medium">Total Completed ({tableFilterDepartment})</CardTitle>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-2xl font-bold">
                            {filteredTotals.totalCompleted}
                        </CardContent>
                    </Card>
                    
                    <Card className="shadow-sm">
                        <CardHeader className="p-3">
                            <CardTitle className="text-sm font-medium">Net Available Capacity ({tableFilterDepartment})</CardTitle>
                        </CardHeader>
                        <CardContent className="p-3 pt-0 text-2xl font-bold">
                            {renderCapacity(filteredTotals.netCapacity)}
                        </CardContent>
                    </Card>
                </div>
                
                {/* --- Commitments Table --- */}
                <div className="flex justify-between items-center mt-4 mb-2">
                    <div className="text-md font-semibold">
                        Open Ticket Details for: <span className="text-primary">{tableFilterDepartment}</span>
                    </div>
                </div>

                {filteredCommitments.length === 0 ? (
                    <div className="p-4 text-center text-gray-500">
                        No unfulfilled commitments found for this SKU in the selected **{tableFilterDepartment}** department.
                    </div>
                ) : (
                    <>
                        <div className="mt-2 text-sm font-medium">
                            Total Remaining Commitment (Filtered): <span className="text-red-500 font-bold">{filteredTotals.totalRemaining} units</span>
                        </div>
                        <Table className="mt-4">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[100px]">Ticket ID</TableHead>
                                    <TableHead>Project Name</TableHead>
                                    <TableHead>Owner</TableHead>
                                    <TableHead>Deadline</TableHead>
                                    <TableHead>Assigned Dept.</TableHead> 
                                    <TableHead className="text-right">Requested Qty</TableHead>
                                    <TableHead className="text-right">Completed Qty</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {displayCommitments.parentTickets.map((parentItem) => (
                                    <ExpandedCommitmentRow 
                                        key={parentItem.ticket_id} 
                                        // Pass parent item with isChild set to false
                                        parent={{...parentItem, isChild: false}} 
                                        // Pass its children
                                        children={
                                            // Ensure children are mapped to DisplayCommitmentItem type
                                            (displayCommitments.childMap.get(parentItem.ticket_id) || []).map(c => ({...c, isChild: true}))
                                        }
                                        formatDateGlobal={formatDateGlobal}
                                    />
                                ))}
                            </TableBody>
                        </Table>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};

export default CommitmentDetailDialog;