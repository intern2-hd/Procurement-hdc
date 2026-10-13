// Standalone layout for vendor-facing pages — no nav bar, no footer, no auth.
// Vendors access this via a public token link from WhatsApp/Email.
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
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <main className="min-h-screen bg-gray-50 text-gray-900">{children}</main>
      <Toaster />
    </ThemeProvider>
  );
}
