"use client";

import * as React from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DatePickerProps {
  value?: Date | string | undefined;
  date?: Date | string | undefined;
  onChange?: (date: Date | undefined) => void;
  setDate?: (date: Date | undefined) => void;
  onSelect?: (date: Date | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function DatePicker({
  value,
  date,
  onChange,
  setDate,
  onSelect,
  placeholder = "Select date",
  disabled,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);

  const actualValue = value ?? date;
  const handleChange = onChange ?? setDate ?? onSelect;

  // Convert string (if any) to Date for Calendar input
  let selectedDate: Date | undefined;
  if (actualValue) {
    const tempDate = typeof actualValue === "string" ? new Date(actualValue) : actualValue;
    selectedDate =
      tempDate instanceof Date && !isNaN(tempDate.getTime()) ? tempDate : undefined;
  }

  return (
    <div className={`flex flex-col gap-3 ${className || ""}`}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            id="date"
            className={`w-full justify-between font-normal ${
              !selectedDate ? "text-muted-foreground" : ""
            }`}
            disabled={disabled}
          >
            {selectedDate ? format(selectedDate, "dd-MM-yyyy") : placeholder}
            <ChevronDownIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto overflow-hidden p-0" align="start">
          <Calendar
            mode="single"
            selected={selectedDate}
            captionLayout="dropdown"
            fromYear={2000}
            toYear={new Date().getFullYear() + 5}
            onSelect={(selectedDate) => {
              if (handleChange) {
                handleChange(selectedDate ?? undefined);
              }
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
