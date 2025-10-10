// client/app/page.tsx (HomePage)

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronDown, Database, ArrowRight } from "lucide-react";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

// CHANGED: Import your card configurations from the central file
import { mainActionCards, updateDataLinks } from "@/config/permissions";

export default function HomePage() {
  const user = useStore((state) => state.user);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const [showUpdateData, setShowUpdateData] = useState(true);
  const [mounted, setMounted] = useState(false);
  const role = user?.role;

  // The local definitions for 'mainActionCards' and 'updateDataLinks' have been removed.

  // This logic now uses the imported configurations
  const accessibleCards = mainActionCards.filter(
    (card) => role !== undefined && card.roles.includes(role),
  );

  const accessibleUpdateLinks = updateDataLinks.filter(
    (link) => role !== undefined && link.roles.includes(role),
  );

  const canUpdateData = accessibleUpdateLinks.length > 0;

  useEffect(() => {
    const checkValidation = async () => {
      const valid = await validationToken();
      if (!valid) {
        router.push("/auth/login");
      }
    };
    checkValidation();
    setMounted(true);
  }, []);

  return (
    <div className="min-h-screen bg-background p-6">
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
          </div>
        </div>

        {/* Navigation Grid */}
        <div
          className={cn(
            "grid gap-6",
            canUpdateData ? "lg:grid-cols-2" : "lg:grid-cols-1 max-w-2xl",
          )}
        >
          {/* Left Column - Main Actions */}
          <div className="space-y-4">
            {accessibleCards.map((card) => {
              const Icon = card.icon; // Get icon from the imported data
              return (
                <Link href={card.url} key={card.title} className="group block">
                  <Card className="border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="p-3 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300">
                            <Icon className="w-6 h-6 text-foreground" />
                          </div>
                          <div>
                            <h3 className="text-xl font-semibold text-foreground">
                              {card.title}
                            </h3>
                            <p className="text-sm text-muted-foreground">
                              {card.description}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>

          {/* Right Column - Update Data */}
          {canUpdateData && (
            <div>
              <Card
                className={cn(
                  "border bg-card transition-all duration-300",
                  showUpdateData && "shadow-lg border-foreground/20",
                )}
              >
                <CardContent className="p-0">
                  <div
                    onClick={() => setShowUpdateData((prev) => !prev)}
                    className="w-full p-6 cursor-pointer group hover:bg-accent/5 transition-colors duration-300"
                  >
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-4">
                        <div
                          className={cn(
                            "p-3 rounded-xl transition-all duration-300",
                            showUpdateData
                              ? "bg-foreground/10 text-foreground"
                              : "bg-muted text-foreground group-hover:bg-foreground/10",
                          )}
                        >
                          <Database className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="text-xl font-semibold text-foreground">
                            Update Data
                          </h3>
                          <p className="text-sm text-muted-foreground">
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
                      showUpdateData ? "max-h-80 opacity-100" : "max-h-0 opacity-0",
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
