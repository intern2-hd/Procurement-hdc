"use client";

import { useState, useEffect, useMemo } from "react";
import {
  MRDepartmentService,
  DepartmentSpendingReport,
  MonthlyTotals,
} from "@/middleware/services/procurement/MRDepartmentService";
import { withAuth } from "@/components/auth/withAuth";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";

// Import your UI components
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";

interface SpendingDetailsProps {
  department: string;
  month: keyof MonthlyTotals;
  year: string;
}

const getYearOptions = () => {
  const currentYear = new Date().getFullYear();
  const years = [];
  for (let i = 0; i < 5; i++) {
    years.push((currentYear - i).toString());
  }
  return years;
};

/**
 * Formats a number into a currency-like string.
 * You can replace this with your app's specific formatting utility.
 */
const formatCurrency = (value: number | null | undefined) => {
  if (value === null || value === undefined || value === 0) {
    return <span className="text-muted-foreground">-</span>;
  }
  // Using toLocaleString to get comma separation, like in your example
  return value.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
};

/**
 * Fixed order of month keys from our API response.
 */
const monthColumns: (keyof MonthlyTotals)[] = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const SpendingDetailsDialogContent = ({
  department,
  month,
  year,
}: SpendingDetailsProps) => {
  // This component will have its own loading/error/data state
  // I'm assuming the detailed data is an array of objects, e.g., MRs or POs
  const [details, setDetails] = useState<any[]>([]); // <-- Change 'any' to your detailed data type
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const fetchDetails = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const monthNumber = monthColumns.indexOf(month) + 1;
        const data = await MRDepartmentService.getDepartmentSpendingDetails(
          parseInt(year, 10),
          monthNumber,
          department,
        );
        setDetails(data);
      } catch (err: any) {
        if (err.status === 204) {
          setDetails([]);
        } else {
          console.error("Failed to fetch details:", err);
          setError("Failed to load details.");
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchDetails();
  }, [department, month, year]);

  // Capitalize month for the title
  const monthName = month.charAt(0).toUpperCase() + month.slice(1);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Spending Details: {department}</DialogTitle>
        <DialogDescription>
          Showing records for {monthName} {year}
        </DialogDescription>
      </DialogHeader>
      <div className="relative h-96 overflow-y-auto pr-4 mt-4">
        {isLoading && (
          // Show a simple loader
          <div className="flex justify-center items-center h-full">
            <p>Loading details...</p>
          </div>
        )}
        {error && (
          <div className="flex justify-center items-center h-full text-destructive">
            {error}
          </div>
        )}
        {!isLoading && !error && (
          <>
            {details.length === 0 ? (
              <p className="text-muted-foreground text-center">
                No detailed records found.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>View</TableHead>
                    <TableHead>PO ID</TableHead>
                    <TableHead>PO Number</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">PO Total</TableHead>
                    <TableHead className="text-right">Month Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {/* Use the correct properties from your SpendingDetail type */}
                  {details.map((item) => (
                    <TableRow key={item.mr_id}>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const mrId = item.mr_id;
                            window.open(`/procurement/mrs/${mrId}`, "_blank");
                          }}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </TableCell>
                      <TableCell>{item.mr_id}</TableCell>
                      <TableCell>{item.po_number || "-"}</TableCell>
                      <TableCell>{item.date || "-"}</TableCell>
                      <TableCell>{item.owner_name}</TableCell>
                      <TableCell>{item.vendor_name}</TableCell>
                      <TableCell>{item.type_name}</TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(item.total_amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(item.bifurcation_amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </div>
    </>
  );
};

// --- Main Page Component ---

const DepartmentSpendingPage = () => {
  const yearOptions = getYearOptions();
  const [selectedYear, setSelectedYear] = useState<string>(yearOptions[0]);
  const [reportData, setReportData] = useState<DepartmentSpendingReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogParams, setDialogParams] = useState<{
    department: string;
    month: keyof MonthlyTotals;
    year: string;
  } | null>(null);

  // Fetch data whenever selectedYear changes
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const year = parseInt(selectedYear, 10);
        const data = await MRDepartmentService.getDepartmentSpendingReport(year);
        setReportData(data);
      } catch (err: any) {
        // Handle 204 "No Content" as a non-error
        if (err.status === 204) {
          setReportData([]); // Set empty data
        } else {
          console.error("Failed to fetch spending report:", err);
          setError("Failed to load data. Please try again.");
          setReportData([]);
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [selectedYear]);

  // Calculate grand totals only when data changes
  const { monthlyGrandTotals, grandTotal } = useMemo(() => {
    const totals: { [key in keyof MonthlyTotals]: number } = {
      jan: 0,
      feb: 0,
      mar: 0,
      apr: 0,
      may: 0,
      jun: 0,
      jul: 0,
      aug: 0,
      sep: 0,
      oct: 0,
      nov: 0,
      dec: 0,
    };
    let total = 0;

    for (const row of reportData) {
      total += row.year_total;
      for (const month of monthColumns) {
        totals[month] += row.monthly_totals[month];
      }
    }
    return { monthlyGrandTotals: totals, grandTotal: total };
  }, [reportData]);

  const handleCellClick = (
    department: string,
    month: keyof MonthlyTotals,
    value: number,
  ) => {
    // Only open the dialog if there is data to show
    if (value > 0) {
      setDialogParams({
        department,
        month,
        year: selectedYear,
      });
    }
  };

  // --- Render Function ---

  const renderTable = () => {
    if (isLoading) {
      // Skeleton loader matching the table structure
      return (
        <>
          {[...Array(5)].map((_, i) => (
            <TableRow key={i}>
              <TableCell>
                <Skeleton className="h-5 w-32" />
              </TableCell>
              {[...Array(12)].map((_, j) => (
                <TableCell key={j} className="text-right">
                  <Skeleton className="h-5 w-20" />
                </TableCell>
              ))}
              <TableCell className="text-right">
                <Skeleton className="h-5 w-24" />
              </TableCell>
            </TableRow>
          ))}
        </>
      );
    }

    if (error) {
      return (
        <TableRow>
          <TableCell colSpan={14} className="text-center text-destructive">
            {error}
          </TableCell>
        </TableRow>
      );
    }

    if (reportData.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={14} className="text-center text-muted-foreground">
            No spending data found for the year {selectedYear}.
          </TableCell>
        </TableRow>
      );
    }

    // Main data rows
    return reportData.map((row) => (
      <TableRow key={row.department}>
        <TableCell className="font-medium sticky left-0 bg-background z-10">
          {row.department}
        </TableCell>
        {monthColumns.map((month) => {
          const cellValue = row.monthly_totals[month];
          return (
            <TableCell
              key={month}
              className={`text-right ${
                cellValue > 0 ? "cursor-pointer hover:font-bold" : ""
              }`}
              onClick={() => handleCellClick(row.department, month, cellValue)}
            >
              {formatCurrency(cellValue)}
            </TableCell>
          );
        })}
        <TableCell className="text-right font-bold">
          {formatCurrency(row.year_total)}
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <div className="container mx-auto p-4">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Payment schedule</h1>
        <div className="flex items-center space-x-2">
          <Label htmlFor="year-select">Year</Label>
          <Select value={selectedYear} onValueChange={setSelectedYear}>
            <SelectTrigger id="year-select" className="w-[120px]">
              <SelectValue placeholder="Select Year" />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((year) => (
                <SelectItem key={year} value={year}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Responsive container for the table.
        The table will scroll horizontally on small screens.
      */}
      <div className="relative w-full overflow-auto border rounded-lg">
        <Table className="min-w-max">
          <TableHeader className="sticky top-0 bg-muted">
            <TableRow>
              {/* Sticky header for Department */}
              <TableHead className="sticky left-0 bg-muted z-10 w-[200px]">
                Department
              </TableHead>
              {monthColumns.map((month) => (
                <TableHead key={month} className="text-right capitalize">
                  {month}
                </TableHead>
              ))}
              <TableHead className="text-right w-[150px]">Year Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>{renderTable()}</TableBody>
          {/* Show footer only if not loading, no error, and data exists
           */}
          {!isLoading && !error && reportData.length > 0 && (
            <TableFooter className="sticky bottom-0 bg-muted">
              <TableRow>
                <TableHead className="sticky left-0 bg-muted z-10 font-bold">
                  Grand Total
                </TableHead>
                {monthColumns.map((month) => (
                  <TableCell
                    key={`total-${month}`}
                    className="text-right font-bold"
                  >
                    {formatCurrency(monthlyGrandTotals[month])}
                  </TableCell>
                ))}
                <TableCell className="text-right font-bold">
                  {formatCurrency(grandTotal)}
                </TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
      <Dialog
        open={!!dialogParams}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDialogParams(null); // Close the dialog
          }
        }}
      >
        <DialogContent className="max-w-5xl">
          {/* Conditionally render the content ONLY when dialogParams is set.
            This ensures the component re-mounts and re-fetches data every time.
          */}
          {dialogParams && (
            <SpendingDetailsDialogContent
              department={dialogParams.department}
              month={dialogParams.month}
              year={dialogParams.year}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

// Use the same auth roles you use for other procurement/admin pages
export default withAuth(DepartmentSpendingPage, [1, 7, 10]);
