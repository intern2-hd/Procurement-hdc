// Standalone layout for vendor-facing pages — no nav bar, no footer, no auth.
// Vendors access this via a public token link from WhatsApp.
import type React from "react";
import { Toaster } from "sonner";
import { ThemeProvider } from "next-themes";

export default function VendorTermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
    >
      <main className="min-h-screen">{children}</main>
      <Toaster />
    </ThemeProvider>
  );
}
