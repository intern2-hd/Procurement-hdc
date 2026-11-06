"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
// ScrollArea, Bell, and BellOff are no longer needed here, removed from imports
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "./ui/theme-toggle";
import { Menu, Search, LogOut } from "lucide-react"; // Only keeping necessary icons
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import Link from "next/link";
import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import {
  mainNavLinks,
  productNavLinks,
  projectNavLinks,
  dashboardNavLinks,
  procurementNavLinks,
  productionNavLinks,
  warehouseNavLinks, // Warehouse module navigation links
  issueNavLinks,
  plannersNavLinks,
  masterTemplateNavLinks,
} from "@/config/permissions";
// import { io } from "socket.io-client"; // SocketIO logic should move to NotificationDialog

// NEW: Import your dedicated notification component
import { NotificationDialog } from "./ui/notificationDialog";

// Define types for better safety
type NavLink = {
  name: string;
  url: string;
  roles: number[];
};

export function Navigation() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const setSearchTerm = useSearchStore((state) => state.setSearchTerm);
  const [inputValue, setInputValue] = useState(searchTerm);

  const logout = useStore((state) => state.logout);
  const token = useStore((state) => state.token);
  const user = useStore((state) => state.user);
  const selectedLocation = useStore((state) => state.selectedLocation);
  const setSelectedLocation = useStore((state) => state.setSelectedLocation);
  const role = user?.role;
  const router = useRouter();
  const pathname = usePathname();

  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  useEffect(() => {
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
    setInputValue(newValue);
    if (newValue === "") {
      setSearchTerm("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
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
    // Note: If you keep socket in Navigation, re-add disconnect here.
    // If you move it to NotificationDialog, you may not need it here.
  };

  // Determine which contextual navbar to show.
  let contextualNavLinks: NavLink[] = []; // Default to empty
  if (pathname.startsWith("/procurement")) {
    contextualNavLinks = procurementNavLinks;
  } else if (pathname.startsWith("/project-house")) {
    contextualNavLinks = projectNavLinks;
  } else if (pathname.startsWith("/product-master")) {
    contextualNavLinks = productNavLinks;
  } else if (pathname.startsWith("/dashboard")) {
    contextualNavLinks = dashboardNavLinks;
  } else if (pathname.startsWith("/worker-task-master")) {
    contextualNavLinks = productionNavLinks;
  } else if (pathname.startsWith("/warehouse")) {
    contextualNavLinks = warehouseNavLinks;
  } else if (pathname.startsWith("/issues")) {
    contextualNavLinks = issueNavLinks;
  } else if (pathname.startsWith("/planners")) {
    contextualNavLinks = plannersNavLinks;
  } else if (pathname.startsWith("/master-template")) {
    contextualNavLinks = masterTemplateNavLinks;
  }

  const renderNavbar = (links: NavLink[], isMobile: boolean = false) => {
    return (
      <nav
        className={
          isMobile
            ? "grid gap-6 px-2 py-9"
            : "flex items-center space-x-2 lg:space-x-4 text-sm font-medium"
        }
      >
        {links.map((link) => {
          const hasAccess = role !== undefined && link.roles.includes(role);

          if (hasAccess) {
            return (
              <Link
                href={link.url}
                key={link.url}
                className="text-foreground px-2 py-1.5 rounded-md transition-all duration-200 hover:bg-primary hover:text-primary-foreground"
              >
                {link.name}
              </Link>
            );
          }
          return null; // Don't render the link if user doesn't have access
        })}
      </nav>
    );
  };

  if (pathname?.startsWith("/vendor-terms")) {
    return null;
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 print:hidden">
      <div className="container flex h-16 items-center justify-between">
        {/* Logo */}
        <div className="mr-4 flex">
          {role === 6 ? (
            <div className="mr-6 flex items-center space-x-2 cursor-not-allowed text-muted-foreground">
              <span className="hidden font-bold sm:inline-block">Hair Drama</span>
            </div>
          ) : (
            <Link
              href="/"
              className="mr-6 flex items-center space-x-2 hover:scale-105 transition-all duration-200"
            >
              <span className="hidden font-bold sm:inline-block">Hair Drama</span>
            </Link>
          )}
        </div>

        {!token ? (
          <div className="w-full flex justify-end">
            <ThemeToggle />
          </div>
        ) : (
          <>
            {/* Desktop Navbar */}
            <div className="hidden md:flex items-center space-x-6">
              {contextualNavLinks.length > 0
                ? renderNavbar(contextualNavLinks)
                : renderNavbar(mainNavLinks)}
            </div>

            {/* Mobile Navbar */}
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  className="mr-2 px-0 text-base hover:bg-transparent md:hidden"
                >
                  <Menu className="h-6 w-6" />
                  <span className="sr-only">Toggle Menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="pr-0">
                <DialogTitle className="sr-only">Main navigation</DialogTitle>
                {/* Render both sets of links in the mobile menu */}
                {contextualNavLinks.length > 0
                  ? renderNavbar(contextualNavLinks, true)
                  : renderNavbar(mainNavLinks, true)}
              </SheetContent>
            </Sheet>

            <div className="flex flex-1 items-center justify-between space-x-2 md:justify-end">
              <div className="w-full flex-1 md:w-auto md:flex-none">
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search..."
                    className="pl-8 md:w-[150px] lg:w-[200px] xl:w-[300px] transition-all"
                    value={inputValue}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                  />
                </div>
              </div>

              {/* --- NEW: Use the dedicated NotificationDialog component --- */}
              <NotificationDialog />
              {/* -------------------------------------------------------- */}
              
              {/* Location Toggle (For Admins - Role 7/1) */}
              {(role === 7 || role === 1) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8">
                      {selectedLocation || "Ahmedabad"}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setSelectedLocation("Ahmedabad")}>
                      Ahmedabad
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSelectedLocation("Delhi")}>
                      Delhi
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-auto px-3 py-2 text-sm font-medium"
                  >
                    <span
                      className="relative w-8 h-8 inline-flex items-center justify-center rounded-full bg-secondary text-secondary-foreground"
                      title={user?.email || "User"}
                    >
                      {user?.email?.charAt(0)?.toUpperCase() || "U"}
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
