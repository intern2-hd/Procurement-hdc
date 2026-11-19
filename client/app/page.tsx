// client/app/page.tsx (HomePage)

"use client";
import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ChevronDown,
  Database,
  ArrowRight,
  RefreshCw,
  Loader2,
} from "lucide-react";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { formatDistanceToNow, differenceInMilliseconds, isValid } from "date-fns";

// CHANGED: Import your card configurations from the central file
import { mainActionCards, updateDataLinks } from "@/config/permissions";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { toast } from "sonner";
import { StaleDataWarning } from "@/components/stale-data-warning";
import useTimestampStore from "@/stores/timestampStore";

const SYNC_COOLDOWN_MS = 15 * 60 * 1000;

export default function HomePage() {
  const user = useStore((state) => state.user);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const [showUpdateData, setShowUpdateData] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncingTally, setIsSyncingTally] = useState(false);
  const role = user?.role;
  const invalidateCache = useTimestampStore((state) => state.invalidateCache);

  // This logic now uses the imported configurations
  const accessibleCards = mainActionCards.filter(
    (card) => role !== undefined && card.roles.includes(role),
  );

  const accessibleUpdateLinks = updateDataLinks.filter(
    (link) => role !== undefined && link.roles.includes(role),
  );

  const canUpdateData = accessibleUpdateLinks.length > 0;
  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );
  const [lastTallySyncTime, setLastTallySyncTime] = useState<string | null>(null);
  const [tallyConnectorTime, setTallyConnectorTime] = useState<string | null>(null);
  const [tallyConnectorStatus, setTallyConnectorStatus] = useState<string | null>(
    null,
  );
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState<number | null>(
    null,
  );

  const canSeeSync = role !== 6;
  const fetchLastStockUploadTime = async () => {
    try {
      const res = await OrderSkuService.getLastStockUploadTime();
      setLastStockUploadTime(res.last_stock_upload_time);
    } catch (err) {
      console.error("Failed to load stock timestamp:", err);
    }
  };

  const fetchLastTallySyncTime = async () => {
    try {
      const res = await OrderSkuService.getLastTallySyncTime();
      setLastTallySyncTime(res.last_sync_time);
      setTallyConnectorTime(res.tally_connector_sync_time);
      setTallyConnectorStatus(res.tally_connector_sync_status);
    } catch (err) {
      console.error("Failed to load tally timestamp:", err);
    }
  };

  useEffect(() => {
    fetchLastStockUploadTime();
    fetchLastTallySyncTime();
  }, []);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    if (lastStockUploadTime) {
      const lastSyncDate = new Date(lastStockUploadTime);
      if (isValid(lastSyncDate)) {
        const timeDiffMs = differenceInMilliseconds(new Date(), lastSyncDate);
        const initialRemainingMs = SYNC_COOLDOWN_MS - timeDiffMs;

        if (initialRemainingMs > 0) {
          setCooldownRemainingMs(initialRemainingMs);

          interval = setInterval(
            () => {
              const newTimeDiffMs = differenceInMilliseconds(
                new Date(),
                lastSyncDate,
              );
              const newRemainingMs = SYNC_COOLDOWN_MS - newTimeDiffMs;

              if (newRemainingMs <= 0) {
                setCooldownRemainingMs(0);
                fetchLastStockUploadTime();
                if (interval) clearInterval(interval);
              } else {
                setCooldownRemainingMs(newRemainingMs);
              }
            },
            Math.min(initialRemainingMs, 60000),
          );
        } else {
          setCooldownRemainingMs(0);
        }
      } else {
        setCooldownRemainingMs(0);
      }
    } else {
      setCooldownRemainingMs(0);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [lastStockUploadTime]);

  // Calculate Cooldown Status
  const isCooldownActive = useMemo(() => {
    if (lastStockUploadTime && cooldownRemainingMs !== null) {
      return cooldownRemainingMs > 0;
    }
    return false;
  }, [lastStockUploadTime, cooldownRemainingMs]);

  useEffect(() => {
    const checkValidation = async () => {
      const valid = await validationToken();
      if (!valid) {
        window.location.href = "/auth/login";
      }
    };
    checkValidation();
    setMounted(true);
  }, []);

  const handleSyncStock = async () => {
    if (isSyncing || isCooldownActive) return;

    setIsSyncing(true);
    toast.info("Stock Sync started. Please wait...");

    try {
      const res = await OrderSkuService.syncVinculumStock();
      invalidateCache();
      toast.success(res.message || "File uploaded successfully!", {
        description: `reset: ${res.reset}, Skipped: ${res.skipped}, Uploaded: ${res.total_uploaded}, Updated: ${res.updated}`,
      });
      fetchLastStockUploadTime();
    } catch (error: any) {
      toast.error("Stock Sync Failed", {
        description: error.message,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncTally = async () => {
    if (isSyncingTally) return;

    setIsSyncingTally(true);
    toast.info("Tally Sync started. Connecting to database...");

    try {
      const res = await OrderSkuService.syncTallyData();
      toast.success(res.message);
      invalidateCache();
      fetchLastTallySyncTime();
    } catch (error: any) {
      const backendMessage =
        error.body?.data?.message || error.body?.message || error.message;
      toast.error("Tally Sync Failed", {
        description: backendMessage,
      });
    } finally {
      setIsSyncingTally(false);
    }
  };

  const parseTallyDate = (dateStr: string | null) => {
    if (!dateStr) return 0;
    try {
      const parts = dateStr.split(", ");
      if (parts.length === 2) {
        const [day, month, year] = parts[0].split("/");
        return new Date(`${month}/${day}/${year} ${parts[1]}`).getTime();
      }
    } catch (e) {
      // ignore
    }
    return new Date(dateStr).getTime();
  };

  const connectorTimeMs = parseTallyDate(tallyConnectorTime);
  const dbTimeMs = lastTallySyncTime ? new Date(lastTallySyncTime).getTime() : 0;
  const isTallySyncEnabled = connectorTimeMs > dbTimeMs;

  let tallyButtonText = "Sync from Tally";
  if (isSyncingTally) {
    tallyButtonText = "Syncing...";
  } else if (isTallySyncEnabled) {
    tallyButtonText = "Sync from Tally";
  } else {
    if (tallyConnectorStatus === "failed") {
      tallyButtonText = "Tally connector sync failed";
    } else {
      tallyButtonText = "Waiting for new Tally data";
    }
  }

  const displayDate = isTallySyncEnabled
    ? lastTallySyncTime
      ? new Date(lastTallySyncTime)
      : null
    : tallyConnectorTime
      ? new Date(connectorTimeMs)
      : null;

  return (
    <div className="min-h-screen bg-background p-6">
      <StaleDataWarning />
      <div
        className={cn(
          "max-w-6xl mx-auto transition-all duration-700",
          mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4",
        )}
      >
        {/* Header Section */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <h2 className="text-lg text-muted-foreground">Welcome back,</h2>
              <h1 className="text-3xl font-bold text-foreground">
                {user?.email?.split("@")[0] || "User"}
              </h1>
            </div>
            {canSeeSync && (
              <div className="flex items-start gap-4">
                <div>
                  {/* Tally Sync Button */}
                  <Button
                    onClick={handleSyncTally}
                    disabled={isSyncingTally || !isTallySyncEnabled}
                    className="space-x-2"
                    variant="outline"
                  >
                    {isSyncingTally ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Database className="mr-2 h-4 w-4" />
                    )}
                    <span>{tallyButtonText}</span>
                  </Button>
                  {(() => {
                    if (!displayDate || !isValid(displayDate)) return null;
                    try {
                      return (
                        <div className="text-xs italic text-center text-gray-600 mt-1">
                          Updated: {formatDistanceToNow(displayDate, { addSuffix: true })}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>

                <div>
                  {/*Sync Stock Button */}
                  <Button
                    onClick={handleSyncStock}
                    disabled={isSyncing || isCooldownActive}
                    className="space-x-2"
                    variant="outline"
                  >
                    {isSyncing ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="mr-2 h-4 w-4" />
                    )}
                    <span>
                      {isSyncing
                        ? "Syncing..."
                        : isCooldownActive
                          ? `Sync Live Stock after ${Math.ceil(
                              (cooldownRemainingMs ?? 0) / 60000,
                            )} min`
                          : "Sync Live Stock"}
                    </span>
                  </Button>
                  {(() => {
                    if (!lastStockUploadTime) return null;
                    try {
                      const d = new Date(lastStockUploadTime);
                      if (!isValid(d)) return null;
                      return (
                        <div className="text-xs italic text-center text-gray-600 mt-1">
                          Updated: {formatDistanceToNow(d, { addSuffix: true })}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Login Prompt when Unauthenticated */}
        {mounted && !role && (
          <div className="flex flex-col items-center justify-center p-12 border rounded-xl bg-card space-y-4 my-6">
            <h3 className="text-xl font-semibold">Please sign in to access your modules</h3>
            <p className="text-sm text-muted-foreground">You need an active account session to view procurement, warehouse, production, and dashboard cards.</p>
            <Button asChild size="lg">
              <Link href="/auth/login">Go to Login Page</Link>
            </Button>
          </div>
        )}

        {/* Navigation Grid */}
        <div className={cn("grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3")}>
          {/* Main Actions */}
          {accessibleCards.map((card) => {
            const Icon = card.icon; // Get icon from the imported data
            return (
              <Link href={card.url} key={card.title} className="group block">
                <Card className="h-fit border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-4">
                      <div className="p-2.5 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300 flex-shrink-0">
                        <Icon className="w-5 h-5 text-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-semibold text-foreground truncate">
                            {card.title}
                          </h3>
                          <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300 flex-shrink-0" />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {card.description}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}

          {/* Update Data Card */}
          {canUpdateData && (
            <Card
              className={cn(
                "border bg-card transition-all duration-300 h-fit",
                showUpdateData && "shadow-lg border-foreground/20",
              )}
            >
              <CardContent className="p-0">
                <div
                  onClick={() => setShowUpdateData((prev) => !prev)}
                  className="w-full p-5 cursor-pointer group hover:bg-accent/5 transition-colors duration-300"
                >
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-4">
                      <div
                        className={cn(
                          "p-2.5 rounded-xl transition-all duration-300 flex-shrink-0",
                          showUpdateData
                            ? "bg-foreground/10 text-foreground"
                            : "bg-muted text-foreground group-hover:bg-foreground/10",
                        )}
                      >
                        <Database className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-foreground">
                          Update Data
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          System configuration
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={cn(
                        "transition-transform duration-300",
                        showUpdateData && "rotate-180",
                      )}
                    >
                      <ChevronDown className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                {/* Dropdown Content */}
                <div
                  className={cn(
                    "transition-all duration-500 ease-in-out overflow-hidden",
                    showUpdateData
                      ? "max-h-[500px] opacity-100"
                      : "max-h-0 opacity-0",
                  )}
                >
                  <div className="px-6 pb-4 bg-muted/30 border-t max-h-72 overflow-y-auto">
                    <div className="grid gap-2 pt-4">
                      {accessibleUpdateLinks.map(
                        ({ title, path, icon: Icon }, index) => (
                          <Link
                            key={title}
                            href={path}
                            className={cn(
                              "group flex items-center gap-3 p-3 rounded-lg transition-all duration-300",
                              "hover:bg-background hover:shadow-sm border border-transparent hover:border-border",
                              mounted &&
                                "animate-in slide-in-from-top-2 duration-300",
                            )}
                            style={{ animationDelay: `${index * 50}ms` }}
                          >
                            <div className="p-2 bg-background rounded-md group-hover:bg-muted transition-colors duration-300">
                              <Icon className="w-4 h-4 text-muted-foreground group-hover:text-foreground" />
                            </div>
                            <span className="text-sm font-medium text-foreground">
                              {title}
                            </span>
                          </Link>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
