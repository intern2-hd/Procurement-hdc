"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Calendar } from "lucide-react";

interface MonthPickerProps {
  value?: Date;
  onChange?: (date: Date) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  minDate?: Date;
  maxDate?: Date;
}

const MonthPicker: React.FC<MonthPickerProps> = ({
  value,
  onChange,
  placeholder = "Select month",
  disabled = false,
  className = "",
  minDate,
  maxDate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(value);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 2 }, (_, i) => currentYear + i);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setSelectedDate(value);
  }, [value]);

  const handleMonthYearSelect = (month: number, year: number) => {
    const firstDateOfMonth = new Date(year, month, 1);

    // Check if the date is within bounds
    if (
      minDate &&
      firstDateOfMonth < new Date(minDate.getFullYear(), minDate.getMonth(), 1)
    ) {
      return;
    }
    if (
      maxDate &&
      firstDateOfMonth > new Date(maxDate.getFullYear(), maxDate.getMonth(), 1)
    ) {
      return;
    }

    setSelectedDate(firstDateOfMonth);
    onChange?.(firstDateOfMonth);
    setIsOpen(false);
  };

  const formatDisplayValue = (date: Date) => {
    return `${months[date.getMonth()]} ${date.getFullYear()}`;
  };

  const isDateDisabled = (month: number, year: number) => {
    const date = new Date(year, month, 1);
    if (minDate && date < new Date(minDate.getFullYear(), minDate.getMonth(), 1)) {
      return true;
    }
    if (maxDate && date > new Date(maxDate.getFullYear(), maxDate.getMonth(), 1)) {
      return true;
    }
    return false;
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`
          flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background
          placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2
          disabled:cursor-not-allowed disabled:opacity-50
          ${isOpen ? "ring-2 ring-ring ring-offset-2" : ""}
        `}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span
            className={selectedDate ? "text-foreground" : "text-muted-foreground"}
          >
            {selectedDate ? formatDisplayValue(selectedDate) : placeholder}
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute top-full z-50 mt-1 w-full rounded-md border bg-popover p-1 shadow-md animate-in fade-in-0 zoom-in-95">
          <div className="grid grid-cols-1 gap-1 max-h-60 overflow-y-auto">
            {years.map((year) => (
              <div key={year} className="space-y-1">
                <div className="px-2 py-1 text-sm font-medium text-muted-foreground sticky top-0 bg-popover">
                  {year}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {months.map((month, monthIndex) => {
                    const isDisabled = isDateDisabled(monthIndex, year);
                    const isSelected =
                      selectedDate &&
                      selectedDate.getMonth() === monthIndex &&
                      selectedDate.getFullYear() === year;

                    return (
                      <button
                        key={`${year}-${monthIndex}`}
                        type="button"
                        className={`
                          relative flex items-center justify-center rounded-sm px-2 py-1.5 text-sm transition-colors
                          hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground
                          ${
                            isSelected
                              ? "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
                              : ""
                          }
                          ${
                            isDisabled
                              ? "text-muted-foreground opacity-50 cursor-not-allowed hover:bg-transparent"
                              : "cursor-pointer"
                          }
                        `}
                        onClick={() =>
                          !isDisabled && handleMonthYearSelect(monthIndex, year)
                        }
                        disabled={isDisabled}
                      >
                        {month.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export { MonthPicker };
