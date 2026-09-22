"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  User as UserIcon,
  Layers,
  ExternalLink,
  Clock,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { NpdProject } from "@/middleware/services/product-master/NpdProjectServices";

interface CalendarViewProps {
  projects: NpdProject[];
}

const MONTH_NAMES = [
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

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

// Vibrant color palette that works beautifully in both Light and Dark themes
const PROJECT_COLOR_THEMES = [
  {
    bar: "bg-emerald-100 dark:bg-emerald-950/80 border-emerald-300 dark:border-emerald-700/70 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-200 dark:hover:bg-emerald-900",
    dot: "bg-emerald-500",
  },
  {
    bar: "bg-rose-100 dark:bg-rose-950/80 border-rose-300 dark:border-rose-700/70 text-rose-900 dark:text-rose-200 hover:bg-rose-200 dark:hover:bg-rose-900",
    dot: "bg-rose-500",
  },
  {
    bar: "bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700/70 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900",
    dot: "bg-amber-500",
  },
  {
    bar: "bg-blue-100 dark:bg-blue-950/80 border-blue-300 dark:border-blue-700/70 text-blue-900 dark:text-blue-200 hover:bg-blue-200 dark:hover:bg-blue-900",
    dot: "bg-blue-500",
  },
  {
    bar: "bg-purple-100 dark:bg-purple-950/80 border-purple-300 dark:border-purple-700/70 text-purple-900 dark:text-purple-200 hover:bg-purple-200 dark:hover:bg-purple-900",
    dot: "bg-purple-500",
  },
  {
    bar: "bg-cyan-100 dark:bg-cyan-950/80 border-cyan-300 dark:border-cyan-700/70 text-cyan-900 dark:text-cyan-200 hover:bg-cyan-200 dark:hover:bg-cyan-900",
    dot: "bg-cyan-500",
  },
  {
    bar: "bg-fuchsia-100 dark:bg-fuchsia-950/80 border-fuchsia-300 dark:border-fuchsia-700/70 text-fuchsia-900 dark:text-fuchsia-200 hover:bg-fuchsia-200 dark:hover:bg-fuchsia-900",
    dot: "bg-fuchsia-500",
  },
];

function getProjectColor(projectId: number) {
  const index = Math.abs(projectId) % PROJECT_COLOR_THEMES.length;
  return PROJECT_COLOR_THEMES[index];
}

interface CalendarDay {
  day: number;
  dateStr: string;
  isCurrentMonth: boolean;
  dayOfWeek: number;
}

export function NpdProjectsCalendarView({ projects }: CalendarViewProps) {
  const router = useRouter();
  const [currentDate, setCurrentDate] = useState(() => new Date());

  // Modal for "+N more" projects on a specific date
  const [selectedDayModal, setSelectedDayModal] = useState<{
    dateStr: string;
    dayFormatted: string;
    projects: NpdProject[];
  } | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Navigation handlers
  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Today ISO date string
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  // Helper to get normalized start & end dates for any project
  const getProjectDateRange = (p: NpdProject) => {
    let start = p.start_date;
    if (!start && p.created_at) {
      start = p.created_at.slice(0, 10);
    }
    let end = p.revised_deadline || p.deadline || start;

    if (!start && !end) return null;
    if (!start) start = end;
    if (!end) end = start;

    const min = start <= end ? start : end;
    const max = start <= end ? end : start;

    return { start: min, end: max };
  };

  // Group calendar into weeks of 7 days
  const weeks = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const startDayOfWeek = firstDay.getDay(); // 0 = Sun
    const daysInCurrentMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: CalendarDay[] = [];

    // 1. Previous month padding days
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevDate = new Date(year, month - 1, d);
      const dateStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({
        day: d,
        dateStr,
        isCurrentMonth: false,
        dayOfWeek: prevDate.getDay(),
      });
    }

    // 2. Current month days
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      const dateObj = new Date(year, month, d);
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({
        day: d,
        dateStr,
        isCurrentMonth: true,
        dayOfWeek: dateObj.getDay(),
      });
    }

    // 3. Next month padding days to complete full weeks
    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let d = 1; d <= remaining; d++) {
        const nextDate = new Date(year, month + 1, d);
        const dateStr = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        days.push({
          day: d,
          dateStr,
          isCurrentMonth: false,
          dayOfWeek: nextDate.getDay(),
        });
      }
    }

    // Chunk into 7-day rows
    const result: CalendarDay[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      result.push(days.slice(i, i + 7));
    }

    return result;
  }, [year, month]);

  const handleDayClick = (dateStr: string) => {
    router.push(`/product-master/npd-projects/create?start_date=${dateStr}`);
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="rounded-2xl border bg-card text-card-foreground shadow-sm overflow-hidden select-none">
        {/* Calendar Header Navigation */}
        <div className="flex items-center justify-between px-6 py-4 bg-muted/40 border-b border-border">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={handlePrevMonth}
              className="h-8 w-8"
              title="Previous Month"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleNextMonth}
              className="h-8 w-8"
              title="Next Month"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleToday}
              className="text-xs font-semibold h-8 px-2.5"
            >
              Today
            </Button>
          </div>

          <h2 className="text-lg md:text-xl font-bold tracking-tight text-foreground">
            {MONTH_NAMES[month]} {year}
          </h2>

          <div className="text-xs font-medium text-muted-foreground">
            {projects.length} Total Projects
          </div>
        </div>

        {/* Weekday Column Headers */}
        <div className="grid grid-cols-7 border-b border-border bg-muted/20 text-center text-[11px] font-bold text-muted-foreground tracking-wider py-2.5">
          {WEEKDAYS.map((day) => (
            <div key={day}>{day}</div>
          ))}
        </div>

        {/* Calendar Weeks Grid */}
        <div className="bg-card divide-y divide-border/70">
          {weeks.map((week, weekIdx) => {
            // Find all active projects during this week
            const weekStartStr = week[0].dateStr;
            const weekEndStr = week[6].dateStr;

            const weekProjects = projects.filter((p) => {
              const range = getProjectDateRange(p);
              if (!range) return false;
              return range.start <= weekEndStr && range.end >= weekStartStr;
            });

            // Stable slots for this week (up to 3 slots)
            const maxVisibleSlots = 3;
            const slottedProjects = weekProjects.slice(0, maxVisibleSlots);

            return (
              <div
                key={`week-${weekIdx}`}
                className="grid grid-cols-7 auto-rows-fr divide-x divide-border/70 min-h-[115px] sm:min-h-[125px]"
              >
                {week.map((dayObj, dayIdx) => {
                  const { day, dateStr, isCurrentMonth } = dayObj;
                  const isToday = dateStr === todayStr;

                  // All projects active on this specific date
                  const dayProjects = projects.filter((p) => {
                    const range = getProjectDateRange(p);
                    if (!range) return false;
                    return dateStr >= range.start && dateStr <= range.end;
                  });

                  const extraCount =
                    dayProjects.length > maxVisibleSlots
                      ? dayProjects.length - maxVisibleSlots
                      : 0;

                  return (
                    <div
                      key={dateStr}
                      onClick={() => handleDayClick(dateStr)}
                      className={`p-2 flex flex-col justify-between transition-colors cursor-pointer group relative ${
                        !isCurrentMonth
                          ? "bg-muted/15 opacity-40 hover:opacity-75"
                          : "bg-card hover:bg-muted/30"
                      }`}
                      title={`Click to create project starting ${dateStr}`}
                    >
                      {/* Day Number Header */}
                      <div className="flex items-center justify-between mb-1.5 z-10">
                        {isToday ? (
                          <span className="w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center text-xs font-bold shadow-md ring-2 ring-purple-400/30">
                            {day}
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-semibold ${
                              isCurrentMonth
                                ? "text-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            {day}
                          </span>
                        )}

                        <div className="flex items-center gap-1">
                          <Plus className="h-3 w-3 opacity-0 group-hover:opacity-60 transition-opacity text-muted-foreground" />
                          {dayProjects.length > 0 && isCurrentMonth && (
                            <span className="text-[10px] font-bold text-muted-foreground">
                              {dayProjects.length}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Continuous Event Lines / Slots */}
                      <div className="flex-1 space-y-1.5 overflow-hidden z-10">
                        {slottedProjects.map((p) => {
                          const range = getProjectDateRange(p);
                          if (!range) return null;

                          const isActiveOnThisDay =
                            dateStr >= range.start && dateStr <= range.end;

                          if (!isActiveOnThisDay) {
                            // Empty placeholder to preserve vertical slot alignment across the week
                            return <div key={`empty-${p.id}`} className="h-6" />;
                          }

                          const theme = getProjectColor(p.id);

                          const isStartOfProject = dateStr === range.start;
                          const isEndOfProject = dateStr === range.end;
                          const isFirstDayOfWeek = dayIdx === 0;

                          // Show project text only on the start date OR on the first visible day of the week
                          const shouldDisplayText =
                            isStartOfProject || isFirstDayOfWeek;

                          // Border and margin formatting to create seamless continuous horizontal ribbons
                          let shapeClasses = "";
                          if (isStartOfProject && isEndOfProject) {
                            shapeClasses = "rounded-md border";
                          } else if (isStartOfProject) {
                            shapeClasses =
                              "rounded-l-md border-y border-l border-r-0 -mr-2 pr-0";
                          } else if (isEndOfProject) {
                            shapeClasses =
                              "rounded-r-md border-y border-r border-l-0 -ml-2 pl-0";
                          } else {
                            // Mid-segment continuing across days
                            shapeClasses = "rounded-none border-y border-x-0 -mx-2";
                          }

                          return (
                            <Tooltip key={`event-${dateStr}-${p.id}`}>
                              <TooltipTrigger asChild>
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(
                                      `/product-master/npd-projects/${p.id}`
                                    );
                                  }}
                                  className={`h-6 flex items-center px-2 cursor-pointer transition-all shadow-xs ${shapeClasses} ${theme.bar}`}
                                >
                                  {shouldDisplayText ? (
                                    <div className="flex items-center gap-1.5 truncate text-[11px] font-semibold leading-none">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${theme.dot}`}
                                      />
                                      <span className="truncate">
                                        {p.project_name}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="w-full h-full" />
                                  )}
                                </div>
                              </TooltipTrigger>
                              <TooltipContent
                                side="top"
                                align="center"
                                className="p-3 max-w-xs shadow-xl space-y-2 z-50 bg-popover text-popover-foreground border-border"
                              >
                                <div className="flex items-center justify-between gap-2 border-b pb-1.5">
                                  <span className="font-bold text-xs">
                                    #{p.id} {p.project_name}
                                  </span>
                                  <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20">
                                    {p.status}
                                  </span>
                                </div>

                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                  <p className="flex items-center gap-1.5 text-foreground">
                                    <UserIcon
                                      size={12}
                                      className="text-muted-foreground"
                                    />
                                    <span>
                                      Owner:{" "}
                                      {p.owner_name || `User #${p.owner_id}`}
                                    </span>
                                  </p>
                                  <p className="flex items-center gap-1.5">
                                    <Clock
                                      size={12}
                                      className="text-muted-foreground"
                                    />
                                    <span>
                                      {range.start} ➔ {range.end}
                                      {p.revised_deadline && (
                                        <span className="text-purple-600 dark:text-purple-400 font-semibold ml-1">
                                          (Revised)
                                        </span>
                                      )}
                                    </span>
                                  </p>
                                  <p className="flex items-center gap-1.5">
                                    <Layers
                                      size={12}
                                      className="text-muted-foreground"
                                    />
                                    <span>{p.sku_count ?? 0} Sample SKUs</span>
                                  </p>
                                </div>
                                <p className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold pt-1 border-t">
                                  Click to open project →
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </div>

                      {/* +N More Button */}
                      {extraCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayModal({
                              dateStr,
                              dayFormatted: formatDateGlobal(dateStr),
                              projects: dayProjects,
                            });
                          }}
                          className="text-[10px] font-bold text-muted-foreground hover:text-purple-600 dark:hover:text-purple-400 text-left pt-0.5 transition-colors z-10"
                        >
                          +{extraCount} more
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Modal for viewing all projects on a day when "+N more" is clicked */}
        <Dialog
          open={!!selectedDayModal}
          onOpenChange={(open) => !open && setSelectedDayModal(null)}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-2 text-base">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  <span>Projects on {selectedDayModal?.dayFormatted}</span>
                </div>
                {selectedDayModal && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 gap-1"
                    onClick={() => {
                      const d = selectedDayModal.dateStr;
                      setSelectedDayModal(null);
                      handleDayClick(d);
                    }}
                  >
                    <Plus className="h-3 w-3" /> New Project
                  </Button>
                )}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-2 max-h-[60vh] overflow-y-auto py-2">
              {selectedDayModal?.projects.map((p) => {
                const theme = getProjectColor(p.id);
                const range = getProjectDateRange(p);

                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      setSelectedDayModal(null);
                      router.push(`/product-master/npd-projects/${p.id}`);
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition-all hover:scale-[1.01] flex items-start justify-between gap-3 ${theme.bar}`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`}
                        />
                        <span className="font-bold text-xs">
                          #{p.id} {p.project_name}
                        </span>
                      </div>
                      <p className="text-[11px] opacity-80 pl-4">
                        Owner: {p.owner_name || `User #${p.owner_id}`} •{" "}
                        {p.sku_count ?? 0} SKUs
                      </p>
                      <p className="text-[10px] opacity-70 pl-4">
                        Duration: {range?.start} ➔ {range?.end}
                        {p.revised_deadline && " (Revised)"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase bg-background/80 border border-border">
                        {p.status}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 opacity-60" />
                    </div>
                  </div>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
