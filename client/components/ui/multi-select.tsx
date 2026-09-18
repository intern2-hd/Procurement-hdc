"use client";

import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Option = {
  label: string;
  value: string;
  renderLabel?: React.ReactNode;
};

interface MultiSelectProps {
  options: Option[];
  selected: Option[];
  onChange: (values: Option[]) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
  options,
  selected,
  onChange,
  placeholder = "Select options...",
  className,
  disabled = false,
}) => {
  const [open, setOpen] = React.useState(false);
  const [triggerWidth, setTriggerWidth] = React.useState<number>();
  const [searchTerm, setSearchTerm] = React.useState("");

  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (open && triggerRef.current) {
      setTriggerWidth(triggerRef.current.getBoundingClientRect().width);
    }
  }, [open]);

  const handleSelect = (option: Option) => {
    if (selected.some((item) => item.value === option.value)) {
      onChange(selected.filter((item) => item.value !== option.value));
    } else {
      onChange([...selected, option]);
    }
  };

  const removeItem = (item: Option) => {
    onChange(selected.filter((i) => i.value !== item.value));
  };

  const filteredOptions = React.useMemo(() => {
    if (!searchTerm) {
      return options.slice(0, 100);
    }
    const term = searchTerm.toLowerCase();
    const matches: Option[] = [];
    for (const opt of options) {
      const label = String(opt?.label || "").toLowerCase();
      const value = String(opt?.value || "").toLowerCase();
      if (label.includes(term) || value.includes(term)) {
        matches.push(opt);
        if (matches.length >= 100) {
          break;
        }
      }
    }
    return matches;
  }, [options, searchTerm]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full justify-between h-10 px-3 py-2 text-sm",
            selected.length > 0 ? "h-auto min-h-10" : "h-10",
            className,
          )}
        >
          <div className="flex flex-wrap gap-1 mr-2">
            {selected.length === 0 ? (
              <span className="text-muted-foreground">{placeholder}</span>
            ) : (
              selected.map((item) => (
                <Badge
                  key={item.value}
                  variant="secondary"
                  className="flex items-center gap-1 px-1.5 py-0.5 text-xs"
                >
                  {item.label}
                  <span
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeItem(item);
                    }}
                    className="cursor-pointer inline-flex items-center justify-center hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </span>
                </Badge>
              ))
            )}
          </div>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-auto" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="p-0 max-h-72 overflow-auto"
        style={{ width: triggerRef.current?.offsetWidth }}
        align="start"
        sideOffset={4}
      >
        <Command>
          <CommandInput
            placeholder="Search options..."
            className="h-9"
            onValueChange={setSearchTerm}
          />
          {filteredOptions.length === 0 ? (
            <CommandEmpty>
              <div className="p-2">
                <p className="text-sm text-muted-foreground mb-1">
                  No results found.
                </p>
              </div>
            </CommandEmpty>
          ) : (
            <CommandGroup>
              {filteredOptions.map((option) => {
                const isSelected = selected.some(
                  (item) => item.value === option.value,
                );
                return (
                  <CommandItem
                    key={option.value}
                    value={String(option.label || "").toLowerCase()}
                    onSelect={() => handleSelect(option)}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                    />
                    {option.renderLabel || option.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
};
