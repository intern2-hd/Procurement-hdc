"use client";

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
}

interface FastSearchableSelectProps {
  options: SelectOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
  clearable?: boolean;
  widthClass?: string;
  autoCloseOnSelect?: boolean;
}

const PAGE_SIZE = 60; // Lightweight batch for instant 60fps rendering

export function FastSearchableSelect({
  options,
  value = "",
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search...",
  emptyMessage = "No results found.",
  className,
  triggerClassName,
  disabled = false,
  clearable = false,
  widthClass = "w-full",
  autoCloseOnSelect = true,
}: FastSearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [triggerWidth, setTriggerWidth] = useState<number | undefined>(undefined);

  // Focus search input and calculate trigger width when opened
  useEffect(() => {
    if (open) {
      if (triggerRef.current) {
        setTriggerWidth(triggerRef.current.getBoundingClientRect().width);
      }
      setVisibleCount(PAGE_SIZE);
      setHighlightedIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      setSearchTerm("");
    }
  }, [open]);

  // Fast substring search filter
  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) {
      return options;
    }
    const cleanSearch = searchTerm.trim().toLowerCase();
    return options.filter((opt) => {
      const matchLabel = opt.label.toLowerCase().includes(cleanSearch);
      const matchSub = opt.subLabel ? opt.subLabel.toLowerCase().includes(cleanSearch) : false;
      return matchLabel || matchSub;
    });
  }, [options, searchTerm]);

  // Sliced items for instant virtual DOM rendering
  const renderedOptions = useMemo(() => {
    return filteredOptions.slice(0, visibleCount);
  }, [filteredOptions, visibleCount]);

  // Infinite scroll loader
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
      if (scrollHeight - scrollTop - clientHeight < 120) {
        setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredOptions.length));
      }
    },
    [filteredOptions.length]
  );

  // Explicit Wheel Listener to bypass Radix Dialog scroll locks
  useEffect(() => {
    if (!open) return;
    const listEl = listRef.current;
    if (!listEl) return;

    const handleWheel = (e: WheelEvent) => {
      e.stopPropagation();
      listEl.scrollTop += e.deltaY;
      
      // Check if near bottom to load more items during wheel scroll
      if (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 120) {
        setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredOptions.length));
      }
    };

    listEl.addEventListener("wheel", handleWheel, { passive: true });
    return () => {
      listEl.removeEventListener("wheel", handleWheel);
    };
  }, [open, filteredOptions.length]);

  const handleSelect = (selectedValue: string) => {
    onChange(selectedValue);
    if (autoCloseOnSelect) {
      setOpen(false);
      setSearchTerm("");
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.min(prev + 1, renderedOptions.length - 1);
        if (next >= visibleCount - 5) {
          setVisibleCount((c) => Math.min(c + PAGE_SIZE, filteredOptions.length));
        }
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (renderedOptions[highlightedIndex]) {
        handleSelect(renderedOptions[highlightedIndex].value);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  return (
    <div className={cn("relative", widthClass, className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn(
              "w-full justify-between border-input bg-white hover:bg-slate-50/80 text-left font-normal transition-all",
              triggerClassName
            )}
          >
            <span className={cn("truncate", !selectedOption && "text-muted-foreground")}>
              {selectedOption ? selectedOption.label : placeholder}
            </span>
            <div className="flex items-center gap-1 shrink-0 ml-2">
              {clearable && value && !disabled && (
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange("");
                  }}
                  className="rounded-full p-0.5 hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
            </div>
          </Button>
        </PopoverTrigger>

        <PopoverContent
          data-scroll-lock-ignore="true"
          className="p-0 shadow-2xl border border-slate-200 rounded-2xl bg-white overflow-hidden z-[99999]"
          style={{ width: triggerWidth ? `${Math.max(triggerWidth, 260)}px` : "100%" }}
          align="start"
          sideOffset={6}
          onWheel={(e) => e.stopPropagation()}
        >
          {/* Search Input Bar */}
          <div className="flex items-center px-3 py-2.5 border-b border-slate-100 bg-slate-50/80">
            <Search className="mr-2 h-4 w-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setVisibleCount(PAGE_SIZE);
                setHighlightedIndex(0);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}
              onKeyDown={handleKeyDown}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs font-medium placeholder:text-slate-400 focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setHighlightedIndex(0);
                }}
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Scrollable Results List with explicit wheel and touch support */}
          <div
            ref={listRef}
            data-scroll-lock-ignore="true"
            onScroll={handleScroll}
            onWheel={(e) => e.stopPropagation()}
            className="max-h-[260px] overflow-y-auto overscroll-contain p-1.5 space-y-0.5"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {renderedOptions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 font-medium">
                {emptyMessage}
              </div>
            ) : (
              renderedOptions.map((opt, index) => {
                const isSelected = opt.value === value;
                const isHighlighted = index === highlightedIndex;

                return (
                  <div
                    key={opt.value}
                    role="button"
                    tabIndex={0}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSelect(opt.value);
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSelect(opt.value);
                    }}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={cn(
                      "flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors outline-none select-none",
                      isSelected
                        ? "bg-indigo-50 text-indigo-900 font-bold"
                        : isHighlighted
                        ? "bg-slate-100/90 text-slate-900"
                        : "text-slate-700 hover:bg-slate-100/80 active:bg-slate-200/60"
                    )}
                  >
                    <div className="flex flex-col truncate pr-2">
                      <span className="truncate">{opt.label}</span>
                      {opt.subLabel && (
                        <span className="text-[10px] text-slate-400 truncate">
                          {opt.subLabel}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 text-indigo-600 shrink-0 ml-2" />
                    )}
                  </div>
                );
              })
            )}

            {/* Indicator when more results exist */}
            {filteredOptions.length > renderedOptions.length && (
              <div className="py-2 text-center text-[10px] text-slate-400 font-semibold bg-slate-50 rounded-lg my-1">
                Scroll to load more ({renderedOptions.length} of {filteredOptions.length})
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
