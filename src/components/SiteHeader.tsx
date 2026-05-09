import { Link } from "@tanstack/react-router";
import { ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { PercLogo } from "./PercLogo";

const navItems = [
  { label: "Home", to: "/" as const },
  { label: "Dashboard", to: "/dashboard" as const },
  { label: "Documentation", to: "/documentation" as const },
];

export function SiteHeader() {
  const [atTop, setAtTop] = useState(true);

  useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY < 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="absolute top-0 left-0 right-0 z-30">
      <div
        className={`mx-auto flex max-w-7xl items-center justify-between px-6 py-4 md:px-10 transition-opacity duration-300 ${
          atTop ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        <Link to="/" className="flex items-center gap-2.5 group">
          <PercLogo className="h-8 w-7 transition-transform group-hover:scale-110" />
          <span className="text-lg font-bold tracking-tight">
            perc<span style={{ color: "var(--brand)" }}>.</span>su
          </span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium md:flex">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: true }}
              className="group relative text-foreground/70 transition-colors hover:text-foreground data-[status=active]:text-foreground"
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  <span
                    className={`absolute -bottom-1 left-0 h-0.5 rounded-full transition-all duration-300 ${
                      isActive ? "w-full" : "w-0 group-hover:w-full"
                    }`}
                    style={{ background: "var(--gradient-brand)" }}
                  />
                </>
              )}
            </Link>
          ))}
          <a href="/#pricing" className="text-foreground/70 transition-colors hover:text-foreground">Pricing</a>
          <a href="#" className="text-foreground/70 transition-colors hover:text-foreground">Status</a>
        </nav>

        <a
          href="/#pricing"
          className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-brand-foreground transition-all hover:scale-[1.04] hover:shadow-[var(--shadow-brand)]"
          style={{ background: "var(--gradient-brand)", boxShadow: "var(--shadow-brand)" }}
        >
          <ShoppingCart className="h-4 w-4" />
          Purchase
        </a>
      </div>
    </header>
  );
}
