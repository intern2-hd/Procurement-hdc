"use client";

import { useState, useEffect, useMemo } from "react";
import {
  MRDepartmentService,
  DepartmentSpendingReport,
  MonthlyTotals,
} from "@/middleware/services/procurement/MRDepartmentService";
import { withAuth } from "@/components/auth/withAuth";

// Import your UI components
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

// --- Main Page Component ---

const DepartmentSpendingPage = () => {
  const yearOptions = getYearOptions();
  const [selectedYear, setSelectedYear] = useState<string>(yearOptions[0]);
  const [reportData, setReportData] = useState<DepartmentSpendingReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        <TableCell className="font-medium sticky left-0 bg-background">
          {row.department}
        </TableCell>
        {monthColumns.map((month) => (
          <TableCell key={month} className="text-right">
            {formatCurrency(row.monthly_totals[month])}
          </TableCell>
        ))}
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
    </div>
  );
};

// Use the same auth roles you use for other procurement/admin pages
export default withAuth(DepartmentSpendingPage, [1, 7, 10]);
