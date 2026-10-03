import React, { useEffect, useMemo, useState } from "react";
import { useDebounce } from "use-debounce";

interface ComboboxOption {
  label: string;
  value: string;
}

interface OptimizedComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minSearchChars?: number;
  maxResults?: number;
  searchDelay?: number;
  className?: string;
  disabled?: boolean;
}

const OptimizedCombobox = React.forwardRef<
  HTMLInputElement,
  OptimizedComboboxProps
>(
  (
    {
      options,
      value = "",
      onChange,
      placeholder = "Type to search...",
      minSearchChars = 3,
      maxResults = 100,
      searchDelay = 300,
      className = "",
      disabled = false,
    },
    ref,
  ) => {
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const [searchTerm, setSearchTerm] = useState<string>("");
    const [debouncedSearchTerm] = useDebounce(searchTerm, searchDelay);
    const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
    const inputRef = React.useRef<HTMLInputElement>(null);

    React.useImperativeHandle(ref, () => inputRef.current!);

    useEffect(() => {
      const strVal = String(value ?? "").trim();
      const selectedOption = options.find(
        (option) =>
          String(option.value).trim() === strVal ||
          String(option.label).trim() === strVal,
      );
      setSearchTerm(selectedOption ? selectedOption.label : (value ? String(value) : ""));
    }, [value, options]);

    // Filter and limit options based on search term
    const filteredOptions = useMemo((): ComboboxOption[] => {
      // Don't show options until user types minimum characters
      if (!debouncedSearchTerm || debouncedSearchTerm.length < minSearchChars) {
        return [];
      }

      const filtered = options
        .filter((option) =>
          String(option.label || "")
            .trim()
            .toLowerCase()
            .startsWith(debouncedSearchTerm.trim().toLowerCase()),
        )
        .sort((a, b) => {
          // Move exact match to top
          const search = debouncedSearchTerm.trim().toLowerCase();
          const aLabel = String(a.label || "")
            .trim()
            .toLowerCase();
          const bLabel = String(b.label || "")
            .trim()
            .toLowerCase();

          if (aLabel === search) return -1;
          if (bLabel === search) return 1;

          // Otherwise, sort by length (shorter matches first)
          return aLabel.length - bLabel.length;
        });

      // Limit results to prevent performance issues
      return filtered.slice(0, maxResults);
    }, [options, debouncedSearchTerm, minSearchChars, maxResults]);

    useEffect(() => {
      setHighlightedIndex(-1);
    }, [filteredOptions]);

    // Find selected option for display
    const strVal = String(value ?? "").trim();
    const selectedOption = options.find(
      (option: ComboboxOption) =>
        String(option.value).trim() === strVal ||
        String(option.label).trim() === strVal,
    );
    const displayValue = selectedOption ? selectedOption.label : (value ? String(value) : "");

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
      const inputValue = e.target.value;
      setSearchTerm(inputValue);

      // Clear selection if user is typing something different
      if (inputValue !== displayValue) {
        onChange("");
      }

      setIsOpen(true);
    };

    const handleOptionSelect = (option: ComboboxOption): void => {
      onChange(option.value);
      setSearchTerm(option.label);
      setIsOpen(false);
      // Explicitly focus back to input
      setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
    };

    const handleInputClick = (): void => {
      setIsOpen(true);
      // If there's a selected value, show it in search
      if (displayValue && !searchTerm) {
        setSearchTerm(displayValue);
      }
    };

    const handleBlur = (): void => {
      // Delay closing to allow option selection
      setTimeout(() => {
        setIsOpen(false);
        // Reset search term to selected value or empty
        setSearchTerm(displayValue || "");
      }, 200);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : 0,
        );
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredOptions.length - 1,
        );
      }

      if (
        e.key === "Enter" &&
        highlightedIndex >= 0 &&
        highlightedIndex < filteredOptions.length
      ) {
        e.preventDefault();
        handleOptionSelect(filteredOptions[highlightedIndex]);
      }

      if (e.key === "Escape") {
        setIsOpen(false);
        setSearchTerm(displayValue || "");
        setHighlightedIndex(-1);
      }
    };

    return (
      <div className={`relative w-full ${className}`}>
        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={handleInputChange}
          onClick={handleInputClick}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        />

        {isOpen && (
          <div className="absolute z-50 mt-1 w-full rounded-md border border-input bg-popover text-popover-foreground shadow-md max-h-60 overflow-auto">
            {debouncedSearchTerm && debouncedSearchTerm.length < minSearchChars && (
              <div className="px-3 py-2 text-sm text-muted-foreground">
                Type at least {minSearchChars} characters to search...
              </div>
            )}

            {debouncedSearchTerm &&
              debouncedSearchTerm.length >= minSearchChars &&
              filteredOptions.length === 0 && (
                <div className="px-3 py-2 text-sm text-muted-foreground">
                  No results found
                </div>
              )}

            {filteredOptions.map((option: ComboboxOption, index: number) => (
              <div
                key={option.value}
                className={`cursor-pointer select-none px-3 py-2 text-sm rounded-sm
      ${index === highlightedIndex ? "bg-accent text-accent-foreground" : ""}
      ${option.value === value ? "font-semibold" : ""}
      hover:bg-accent hover:text-accent-foreground`}
                onMouseDown={(e: React.MouseEvent) => {
                  e.preventDefault();
                  handleOptionSelect(option);
                }}
              >
                {option.label}
              </div>
            ))}

            {filteredOptions.length === maxResults && (
              <div className="border-t px-3 py-1 text-xs text-muted-foreground">
                Showing first {maxResults} results. Type more to refine...
              </div>
            )}
          </div>
        )}
      </div>
    );
  },
);

OptimizedCombobox.displayName = "OptimizedCombobox";

export { OptimizedCombobox };
