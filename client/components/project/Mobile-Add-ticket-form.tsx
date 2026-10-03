import { useState } from "react";
import { Controller } from "react-hook-form";
import { ChevronDown, ChevronUp, Trash2, Plus } from "lucide-react";
import { Combobox } from "../ui/combobox";

export default function MobileTicketCard({
  index,
  field,
  form,
  ownerOptions,
  DepartmentsTypes,
  TICKET_TYPES,
  channelTypes,
  remove,
  currentTicketType,
}) {
  const [open, setOpen] = useState(true);

  return (
    <div className="mb-4 bg-white dark:bg-gray-900 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
      
      {/* Header */}
      <button
        type="button"
        className="w-full flex justify-between items-center px-4 py-3"
        onClick={() => setOpen(!open)}
      >
        <span className="font-semibold text-gray-900 dark:text-white">
          Ticket #{index + 1}
        </span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>

      {/* Collapsible Content */}
      {open && (
        <div className="px-4 pb-4 space-y-4">

          {/* Owner */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Owner *</label>
            <Controller
              name={`tickets.${index}.owner_id`}
              control={form.control}
              render={({ field }) => (
                <Combobox
                  options={ownerOptions}
                  value={String(field.value || "")}
                  onChange={(v) => field.onChange(Number(v))}
                  placeholder="Select Owner"
                />
              )}
            />
          </div>

          {/* Ticket Type */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Ticket Type *</label>
            <Controller
              name={`tickets.${index}.ticket_type`}
              control={form.control}
              render={({ field }) => (
                <Combobox
                  options={TICKET_TYPES}
                  value={field.value || ""}
                  onChange={(val) => {
                    field.onChange(val);
                    if (val === "Bulk") {
                      form.setValue(
                        `tickets.${index}.Assigned_department`,
                        "collection",
                        { shouldDirty: true },
                      );
                    } else if (val === "Assembling" || val === "Bulk-Ond") {
                      form.setValue(
                        `tickets.${index}.Assigned_department`,
                        "WH-Packaging",
                        { shouldDirty: true },
                      );
                    } else {
                      const dept = form.getValues(
                        `tickets.${index}.Assigned_department`,
                      );
                      if (dept === "collection" || dept === "WH-Packaging") {
                        form.setValue(
                          `tickets.${index}.Assigned_department`,
                          "",
                          { shouldDirty: true },
                        );
                      }
                    }
                  }}
                  placeholder="Select Type"
                />
              )}
            />
          </div>

          {/* Project Name */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Project Name *</label>
            <Controller
              name={`tickets.${index}.project_name`}
              control={form.control}
              render={({ field }) => (
                <input
                  {...field}
                  type="text"
                  className="input-base"
                  placeholder="Enter Project Name"
                />
              )}
            />
          </div>

          {/* Deadline */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Deadline *</label>
            <Controller
              name={`tickets.${index}.deadline_date`}
              control={form.control}
              render={({ field }) => (
                <input
                  {...field}
                  type="date"
                  className="input-base"
                />
              )}
            />
          </div>

          {/* Assigned Department */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Assigned Department *</label>
            <Controller
              name={`tickets.${index}.Assigned_department`}
              control={form.control}
              render={({ field }) => (
                <Combobox
                  options={DepartmentsTypes}
                  value={field.value || ""}
                  onChange={field.onChange}
                  placeholder="Select Department"
                  disabled={["Bulk", "Assembling", "Bulk-Ond"].includes(
                    form.watch(`tickets.${index}.ticket_type`),
                  )}
                />
              )}
            />
          </div>

          {/* Location */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Location *</label>
            <Controller
              name={`tickets.${index}.location`}
              control={form.control}
              render={({ field }) => (
                <Combobox
                  options={[
                    { label: "Ahmedabad", value: "Ahmedabad" },
                    { label: "Delhi", value: "Delhi" },
                  ]}
                  value={field.value || "Ahmedabad"}
                  onChange={(val) => field.onChange(val || "Ahmedabad")}
                  placeholder="Select Location"
                />
              )}
            />
          </div>

          {/* Channel ONLY if Bulk, Customization */}
          {["Bulk", "Customization"].includes(form.watch(`tickets.${index}.ticket_type`)) && (
            <div className="flex flex-col">
              <label className="text-sm font-medium mb-1">
                Channel *
              </label>
              <Controller
                name={`tickets.${index}.channel`}
                control={form.control}
                render={({ field }) => (
                  <Combobox
                    options={channelTypes}
                    value={field.value || ""}
                    onChange={(val) => {
                      field.onChange(val);
                      if (val === "Aza-Fashion") {
                        form.setValue(`tickets.${index}.shipped_to_state_id`, "14");
                        form.setValue(`tickets.${index}.shipped_to_city`, "Mumbai");
                      }
                    }}
                    placeholder="Select Channel"
                  />
                )}
              />
            </div>
          )}

          {/* Remarks */}
          <div className="flex flex-col">
            <label className="text-sm font-medium mb-1">Remarks</label>
            <Controller
              name={`tickets.${index}.remarks`}
              control={form.control}
              render={({ field }) => (
                <textarea
                  {...field}
                  rows={3}
                  className="input-base"
                  placeholder="Enter Remarks"
                />
              )}
            />
          </div>

          {/* Delete Button */}
          <button
            type="button"
            onClick={() => remove(index)}
            className="w-full flex justify-center py-2 mt-3 bg-red-600 text-white rounded-lg"
          >
            <Trash2 className="mr-2" size={18} />
            Remove Ticket
          </button>
        </div>
      )}
    </div>
  );
}
