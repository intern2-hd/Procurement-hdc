import { useEffect, useState, useRef } from "react";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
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
import { ProductTagsService } from "@/middleware";

type Option = {
  label: string;
  value: string;
  owner: string | null;
};

interface MultiSelectTagProps {
  // Support both direct options and selectedIds approaches
  options?: Option[];
  selected?: Option[];
  selectedIds?: number[];
  onChange: (selectedIds: number[], selectedOptions: Option[]) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export const MultiSelectTag: React.FC<MultiSelectTagProps> = ({
  options: initialOptions,
  selected: initialSelected,
  selectedIds,
  onChange,
  placeholder = "Select options...",
  className,
  disabled = false,
}) => {
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<Option[]>(initialOptions || []);
  const [selected, setSelected] = useState<Option[]>(initialSelected || []);
  const [open, setOpen] = useState(false);
  const [triggerWidth, setTriggerWidth] = useState<number>();
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);

  // Handle trigger width measurement
  useEffect(() => {
    if (open && triggerRef.current) {
      setTriggerWidth(triggerRef.current.getBoundingClientRect().width);
    }
  }, [open]);

  // Fetch tags if not provided as props
  useEffect(() => {
    if (initialOptions && initialOptions.length > 0) {
      setOptions(initialOptions);
      return;
    }

    const fetchTags = async () => {
      setLoading(true);
      try {
        const res = await ProductTagsService.getProductTags();
        const tags = res.tags && Array.isArray(res.tags) ? res.tags : [];
        const mappedOptions: Option[] = tags.map((tag) => ({
          label: tag.name || "Unnamed Tag", // Add a fallback for safety
          value: String(tag.id),
          // --- CHANGE: Map the 'owners' field from the API response to our internal Option type ---
          owner: tag.owners || null,
        }));
        setOptions(mappedOptions);
      } catch (error) {
        console.error("Error fetching product tags:", error);
        setOptions([]);
      } finally {
        setLoading(false);
      }
    };

    fetchTags();
  }, [initialOptions]);

  // Handle conversion between selectedIds and selected options
  useEffect(() => {
    if (selectedIds && options.length > 0) {
      const selectedOptions = options.filter((option) =>
        selectedIds.includes(Number(option.value)),
      );
      setSelected(selectedOptions);
    } else {
      // If selectedIds is empty or not provided, clear the selection
      setSelected([]);
    }
  }, [selectedIds, options]);

  // Handle selection of an option
  const handleSelect = (option: Option) => {
    const isSelected = selected.some((item) => item.value === option.value);

    let newSelected: Option[];
    if (isSelected) {
      newSelected = selected.filter((item) => item.value !== option.value);
    } else {
      newSelected = [...selected, option];
    }

    setSelected(newSelected);

    // Handle both callback patterns
    const numericIds = newSelected.map((item) => Number(item.value));
    // --- CHANGE: Always call onChange with both IDs and the full objects ---
    onChange(numericIds, newSelected);
  };

  // Remove a selected item
  const removeItem = (item: Option) => {
    const newSelected = selected.filter((i) => i.value !== item.value);
    setSelected(newSelected);

    const numericIds = newSelected.map((item) => Number(item.value));
    // --- CHANGE: Always call onChange with both IDs and the full objects ---
    onChange(numericIds, newSelected);
  };

  const filteredOptions = options.filter((option) =>
    String(option.label || "")
      .toLowerCase()
      .includes(searchTerm.toLowerCase()),
  );

  // Create a new tag
  const handleCreate = async () => {
    if (!searchTerm.trim()) return;
    try {
      setIsCreating(true);
      const response = await ProductTagsService.postProductTagCreate({
        name: searchTerm.trim(),
      });

      const newOption: Option = {
        label: response.name || searchTerm.trim(),
        value: String(response.id),
        // --- CHANGE: Include owner from the API response ---
        owner: response.owners || null,
      };

      setOptions((prev) => [...prev, newOption]);
      const newSelected = [...selected, newOption];
      setSelected(newSelected);

      const numericIds = newSelected.map((item) => Number(item.value));
      // --- CHANGE: Always call onChange with both IDs and the full objects ---
      onChange(numericIds, newSelected);

      setSearchTerm("");
      setOpen(false);
    } catch (error) {
      console.error("Error creating tag:", error);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled || loading}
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
        style={{ width: triggerWidth }}
        align="start"
        sideOffset={4}
      >
        <Command>
          <CommandInput
            placeholder="Search options..."
            className="h-9"
            onValueChange={setSearchTerm}
            value={searchTerm}
          />
          {loading ? (
            <div className="p-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-8 w-full mb-2 last:mb-0" />
              ))}
            </div>
          ) : filteredOptions.length === 0 && searchTerm.trim() ? (
            <CommandEmpty>
              <div className="p-2 flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  No results found for "{searchTerm}".
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleCreate}
                  disabled={isCreating}
                  className="flex items-center gap-2 self-start"
                >
                  <Plus className="h-4 w-4" />
                  Create "{searchTerm}"
                </Button>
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
                    {option.label}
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
