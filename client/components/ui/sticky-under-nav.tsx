
export function StickyUnderNavbar({ children }: { children: React.ReactNode }) {
  return <div className="sticky top-16 z-40">{children}</div>;
}
