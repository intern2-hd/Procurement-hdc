"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ChevronDown,
  Package,
  ShoppingCart,
  Database,
  Users,
  MapPin,
  FileText,
  Building,
  Zap,
  ArrowRight,
  Handshake,
  LayoutDashboard,
} from "lucide-react";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

export default function HomePage() {
  const routeMap = {
    Users: "/users",
    Vendors: "/users?tab=vendors",
    "MR Department": "/procurement/departments",
    "MR Type": "/procurement/types",
    "MR Reason": "/procurement/reasons",
    "MR Location": "/procurement/locations",
  };

  const user = useStore((state) => state.user);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const [showUpdateData, setShowUpdateData] = useState(true);
  const [mounted, setMounted] = useState(false);

  const role = user?.role;
  const isAdmin = role === 1 || role === 7;

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  useEffect(() => {
    checkValidation();
    setMounted(true);
  }, []);

  const getUpdateDataIcon = (title) => {
    switch (title) {
      case "Users":
        return Users;
      case "Vendors":
        return Handshake;
      case "MR Department":
        return Building;
      case "MR Type":
        return FileText;
      case "MR Reason":
        return Zap;
      case "MR Location":
        return MapPin;
      default:
        return Database;
    }
  };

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
              <div className="flex items-center gap-3">
                <h2 className="text-lg text-muted-foreground">Welcome back,</h2>
              </div>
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
            isAdmin ? "lg:grid-cols-2" : "lg:grid-cols-1 max-w-2xl",
          )}
        >
          {/* Left Column - Main Actions */}
          <div className="space-y-4">
            {/* Procurement Card */}
            <Link href="/procurement/mrs" className="group block">
              <Card className="border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300">
                        <ShoppingCart className="w-6 h-6 text-foreground" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-foreground">
                          Procurement
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          Manage purchase requests
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* Project-hosue Card */}

            <Link href="/project-house/Tickets" className="group block">
              <Card className="border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300">
                        <Building className="w-6 h-6 text-foreground" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-foreground">
                          Project Management
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          Raise a Ticket for Production and Packaging workflows
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300" />
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* Products Card */}
            <Link href="/product-master/products" className="group block">
              <Card className="border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300">
                        <Package className="w-6 h-6 text-foreground" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-foreground">
                          Products
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          Product catalog management
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300" />
                  </div>
                </CardContent>
              </Card>
            </Link>
            {/* Dashboard Card */}
            <Link href="/dashboard" className="group block">
              <Card className="border hover:shadow-lg transition-all duration-300 hover:border-foreground/20 bg-card hover:bg-accent/5">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-muted rounded-xl group-hover:bg-foreground/10 transition-colors duration-300">
                        <LayoutDashboard className="w-6 h-6 text-foreground" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-foreground">
                          Dashboard
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          View key metrics and reports
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-foreground group-hover:translate-x-1 transition-all duration-300" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          </div>

          {/* Right Column - Update Data (Admin Only) */}
          {isAdmin && (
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
                        {Object.entries(routeMap).map(([title, path], index) => {
                          const Icon = getUpdateDataIcon(title);
                          return (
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
                              <span className="text-sm font-medium text-foreground group-hover:text-foreground transition-colors duration-300">
                                {title}
                              </span>
                            </Link>
                          );
                        })}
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
