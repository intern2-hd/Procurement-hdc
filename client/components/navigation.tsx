"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "./ui/theme-toggle";
import { Menu, Search, LogOut } from "lucide-react";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import Link from "next/link";
import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { set } from "date-fns";

export function Navigation() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const setSearchTerm = useSearchStore((state) => state.setSearchTerm);
  const [inputValue, setInputValue] = useState(searchTerm);

  const logout = useStore((state) => state.logout);
  const token = useStore((state) => state.token);
  const user = useStore((state) => state.user);
  const role = user?.role;
  const router = useRouter();
  const pathname = usePathname();

  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  useEffect(() => {
    // We check if searchTerm is not already empty to avoid unnecessary state updates.
    if (searchTerm) {
      setSearchTerm("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    setInputValue(searchTerm);
  }, [searchTerm]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInputValue(newValue); // Update the local state for the input field

    // If the user has cleared the input, reset the search immediately.
    if (newValue === "") {
      setSearchTerm("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      // Only set the search term if the input is not empty
      if (inputValue) {
        setSearchTerm(inputValue);
      }
    }
  };
  const handleLogout = async () => {
    const success = await logout();
    setLogoutDialogOpen(false);
    if (success && role != 6) {
      router.push("/auth/login");
    } else {
      router.push("/auth/vendor");
    }
  };

  // const isProductPage = pathname.startsWith("/product-master");
  // const isProcurementPage = pathname.startsWith("/procurement");
  // const isDashboardPage = pathname.startsWith("/dashboard");

  const productNavbarData = {
    name: ["Products", "Categories", "Users", "Brands", "Fabrics", "Sizes", "HSN"],
    url: [
      "/product-master/products",
      "/product-master/categories",
      "/users",
      "/product-master/brands",
      "/product-master/fabrics",
      "/product-master/sizes",
      "/product-master/hsn",
    ],
    access: [10, 10, 20, 2, 2, 2, 2, 2, 10],
  };

  const projectNavbarData = {
    name: ["Project-Section"],
    url: ["/project-house/Tickets"],
    access: [2, 2],
  };
  const dashboardNavbarData = {
    name: ["Overview", "Availability", "Profitability", "Reliability"],
    url: [
      "/dashboard",
      "/dashboard/inventory",
      "/dashboard/profitability",
      "/dashboard/reliability",
    ],
    access: [2, 2, 2, 2],
  };

  const procurementNavbarData = {
    name: ["PRs", "RFQs", "PO-REQs", "PO"],
    url: [
      "/procurement/prs",
      "/procurement/rfqs",
      "/procurement/mrs",
      "/procurement/add-new-purchse-order",
    ],
    access: [2, 2, 2, 2],
  };

  const homeNavbarData = {
    // name: ["Products", "Procurement"],
    name: [],
    // url: ["/product-master/products", "/procurement/mrs"],
    url: [],
    // access: [2, 2],
    access: [],
  };

  let currentNavbarData = homeNavbarData;
  if (pathname.startsWith("/procurement")) {
    currentNavbarData = procurementNavbarData;
  } else if (pathname.startsWith("/project-house")) {
    currentNavbarData = projectNavbarData;
  } else if (pathname.startsWith("/product-master")) {
    currentNavbarData = productNavbarData;
  } else if (pathname.startsWith("/dashboard")) {
    currentNavbarData = dashboardNavbarData;
  }
  const renderFullNavbar = (navbarData: {
    name: Array<string>;
    url: Array<string>;
    access: Array<number>;
  }) => {
    return (
      <nav className="flex items-center space-x-6 text-sm font-medium">
        {navbarData.name.map((item: string, index: number) => {
          if (
            role != undefined &&
            (role <= navbarData.access[index] || role === 7)
          ) {
            return (
              <Link
                href={navbarData.url[index]}
                key={navbarData.url[index]}
                className="text-foreground px-2 py-1.5 rounded-md transition-all duration-200 hover:bg-primary hover:text-primary-foreground"
              >
                {navbarData.name[index]}
              </Link>
            );
          } else {
            return null;
          }
        })}
      </nav>
    );
  };

  const renderMobileNavbar = (navbarData: {
    name: Array<string>;
    url: Array<string>;
    access: Array<number>;
  }) => {
    return (
      <Sheet>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            className="mr-2 px-0 text-base hover:bg-transparent focus-visible:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 md:hidden"
          >
            <Menu className="h-6 w-6" />
            <span className="sr-only">Toggle Menu</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="pr-0">
          <DialogTitle className="sr-only">Main navigation</DialogTitle>
          <nav className="grid gap-6 px-2 py-9">
            {navbarData.name.map((item, index) => {
              if (role != undefined && role <= navbarData.access[index]) {
                return (
                  <Link
                    href={navbarData.url[index]}
                    key={navbarData.url[index]}
                    className="text-foreground px-2 py-1.5 rounded-md transition-all duration-200 hover:bg-primary hover:text-primary-foreground"
                  >
                    {navbarData.name[index]}
                  </Link>
                );
              }
            })}
          </nav>
        </SheetContent>
      </Sheet>
    );
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 items-center justify-between">
        {/* Logo - Always visible */}
        <div className="mr-4 flex">
          {role === 6 ? (
            // If role is 6, render a non-clickable span with disabled styles
            <div className="mr-6 flex items-center space-x-2 cursor-not-allowed text-muted-foreground">
              <span className="hidden font-bold sm:inline-block">Hair Drama</span>
            </div>
          ) : (
            // For all other roles, render the normal clickable link
            <Link
              href="/"
              className="mr-6 flex items-center space-x-2 hover:scale-105 transition-all duration-200"
            >
              <span className="hidden font-bold sm:inline-block">Hair Drama</span>
            </Link>
          )}
        </div>
        {!token ? (
          // If not logged in, only ThemeToggle is shown
          <div className="w-full flex justify-end">
            <ThemeToggle />
          </div>
        ) : (
          <>
            {/* Desktop Navbar */}
            <div className="hidden md:flex">
              {renderFullNavbar(currentNavbarData)}
            </div>

            {/* Mobile Navbar */}
            {renderMobileNavbar(currentNavbarData)}

            <div className="flex flex-1 items-center justify-between space-x-2 md:justify-end">
              <div className="w-full flex-1 md:w-auto md:flex-none">
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search..."
                    className="pl-8 md:w-[300px] lg:w-[400px]"
                    value={inputValue}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                  />
                </div>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-auto px-3 py-2 text-sm font-medium"
                  >
                    <span
                      className="md:hidden relative w-8 h-8 inline-flex items-center justify-center rounded-full bg-secondary text-secondary-foreground mr-1"
                      title={user?.email || "User"}
                    >
                      {user?.email?.charAt(0)?.toUpperCase() || "U"}
                    </span>
                    <span className="hidden md:inline">
                      {user?.email || "User"}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  sideOffset={4}
                  className="min-w-[180px]"
                >
                  <DropdownMenuItem
                    onClick={() => setLogoutDialogOpen(true)}
                    className="cursor-pointer text-destructive"
                  >
                    <LogOut className="w-4 h-4 mr-2" />
                    Logout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Dialog open={logoutDialogOpen} onOpenChange={setLogoutDialogOpen}>
                <DialogContent aria-describedby="" className="max-w-sm">
                  <DialogTitle asChild>
                    <VisuallyHidden>Logout Confirmation</VisuallyHidden>
                  </DialogTitle>

                  <p>Are you sure you want to logout?</p>

                  <div className="flex justify-end gap-2 mt-4">
                    <Button
                      variant="secondary"
                      onClick={() => setLogoutDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleLogout}>Yes, Logout</Button>
                  </div>
                </DialogContent>
              </Dialog>
              <ThemeToggle />
            </div>
          </>
        )}
      </div>
    </header>
  );
}
