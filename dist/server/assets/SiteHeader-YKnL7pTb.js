import { r as reactExports, T as jsxRuntimeExports } from "./worker-entry-B9xRvkcZ.js";
import { L as Link } from "./router-CzGhkmUN.js";
const mergeClasses = (...classes) => classes.filter((className, index, array) => {
  return Boolean(className) && className.trim() !== "" && array.indexOf(className) === index;
}).join(" ").trim();
const toKebabCase = (string) => string.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const toCamelCase = (string) => string.replace(
  /^([A-Z])|[\s-_]+(\w)/g,
  (match, p1, p2) => p2 ? p2.toUpperCase() : p1.toLowerCase()
);
const toPascalCase = (string) => {
  const camelCase = toCamelCase(string);
  return camelCase.charAt(0).toUpperCase() + camelCase.slice(1);
};
var defaultAttributes = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round"
};
const hasA11yProp = (props) => {
  for (const prop in props) {
    if (prop.startsWith("aria-") || prop === "role" || prop === "title") {
      return true;
    }
  }
  return false;
};
const Icon = reactExports.forwardRef(
  ({
    color = "currentColor",
    size = 24,
    strokeWidth = 2,
    absoluteStrokeWidth,
    className = "",
    children,
    iconNode,
    ...rest
  }, ref) => reactExports.createElement(
    "svg",
    {
      ref,
      ...defaultAttributes,
      width: size,
      height: size,
      stroke: color,
      strokeWidth: absoluteStrokeWidth ? Number(strokeWidth) * 24 / Number(size) : strokeWidth,
      className: mergeClasses("lucide", className),
      ...!children && !hasA11yProp(rest) && { "aria-hidden": "true" },
      ...rest
    },
    [
      ...iconNode.map(([tag, attrs]) => reactExports.createElement(tag, attrs)),
      ...Array.isArray(children) ? children : [children]
    ]
  )
);
const createLucideIcon = (iconName, iconNode) => {
  const Component = reactExports.forwardRef(
    ({ className, ...props }, ref) => reactExports.createElement(Icon, {
      ref,
      iconNode,
      className: mergeClasses(
        `lucide-${toKebabCase(toPascalCase(iconName))}`,
        `lucide-${iconName}`,
        className
      ),
      ...props
    })
  );
  Component.displayName = toPascalCase(iconName);
  return Component;
};
const __iconNode = [
  ["circle", { cx: "8", cy: "21", r: "1", key: "jimo8o" }],
  ["circle", { cx: "19", cy: "21", r: "1", key: "13723u" }],
  [
    "path",
    {
      d: "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12",
      key: "9zh506"
    }
  ]
];
const ShoppingCart = createLucideIcon("shopping-cart", __iconNode);
function InteractiveBackground() {
  const ref = reactExports.useRef(null);
  reactExports.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    let raf = 0;
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;
    const onMove = (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!raf) {
        raf = requestAnimationFrame(() => {
          el.style.setProperty("--mx", `${tx}px`);
          el.style.setProperty("--my", `${ty}px`);
          raf = 0;
        });
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "div",
    {
      ref,
      "aria-hidden": true,
      className: "pointer-events-none fixed inset-0 -z-10 overflow-hidden",
      style: {
        background: "var(--gradient-bg)",
        ["--mx"]: "50vw",
        ["--my"]: "30vh"
      },
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            className: "absolute -top-40 -left-32 h-[42rem] w-[42rem] rounded-full blur-3xl opacity-60 animate-aurora-drift",
            style: {
              background: "radial-gradient(circle at 30% 30%, oklch(0.78 0.18 300 / 0.55), transparent 65%)",
              animationDuration: "24s"
            }
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            className: "absolute top-1/3 -right-40 h-[36rem] w-[36rem] rounded-full blur-3xl opacity-50 animate-aurora-drift",
            style: {
              background: "radial-gradient(circle at 50% 50%, oklch(0.72 0.20 315 / 0.5), transparent 65%)",
              animationDuration: "30s",
              animationDirection: "reverse"
            }
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            className: "absolute bottom-[-10rem] left-1/3 h-[34rem] w-[34rem] rounded-full blur-3xl opacity-50 animate-aurora-drift",
            style: {
              background: "radial-gradient(circle at 50% 50%, oklch(0.88 0.10 290 / 0.55), transparent 65%)",
              animationDuration: "26s"
            }
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            className: "absolute inset-0 opacity-[0.22]",
            style: {
              backgroundImage: "radial-gradient(oklch(0.85 0.10 305 / 0.35) 1px, transparent 1px)",
              backgroundSize: "26px 26px",
              maskImage: "radial-gradient(ellipse at 50% 40%, black 35%, transparent 75%)",
              WebkitMaskImage: "radial-gradient(ellipse at 50% 40%, black 35%, transparent 75%)"
            }
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            className: "absolute inset-0 transition-opacity",
            style: {
              background: "radial-gradient(420px circle at var(--mx) var(--my), oklch(0.70 0.22 305 / 0.22), transparent 70%)"
            }
          }
        )
      ]
    }
  );
}
const logoUrl = "/assets/perc-logo-BuJewREU.png";
function PercLogo({ className = "" }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsx(
    "img",
    {
      src: logoUrl,
      alt: "perc.su logo",
      className,
      draggable: false
    }
  );
}
const navItems = [
  { label: "Home", to: "/" },
  { label: "Dashboard", to: "/dashboard" },
  { label: "Documentation", to: "/documentation" }
];
function SiteHeader() {
  const [atTop, setAtTop] = reactExports.useState(true);
  reactExports.useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY < 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return /* @__PURE__ */ jsxRuntimeExports.jsx("header", { className: "absolute top-0 left-0 right-0 z-30", children: /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "div",
    {
      className: `mx-auto flex max-w-7xl items-center justify-between px-6 py-4 md:px-10 transition-opacity duration-300 ${atTop ? "opacity-100" : "opacity-0 pointer-events-none"}`,
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs(Link, { to: "/", className: "flex items-center gap-2.5 group", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(PercLogo, { className: "h-8 w-7 transition-transform group-hover:scale-110" }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-lg font-bold tracking-tight", children: [
            "perc",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { style: { color: "var(--brand)" }, children: "." }),
            "su"
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("nav", { className: "hidden items-center gap-8 text-sm font-medium md:flex", children: [
          navItems.map((item) => /* @__PURE__ */ jsxRuntimeExports.jsx(
            Link,
            {
              to: item.to,
              activeOptions: { exact: true },
              className: "group relative text-foreground/70 transition-colors hover:text-foreground data-[status=active]:text-foreground",
              children: ({ isActive }) => /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
                item.label,
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "span",
                  {
                    className: `absolute -bottom-1 left-0 h-0.5 rounded-full transition-all duration-300 ${isActive ? "w-full" : "w-0 group-hover:w-full"}`,
                    style: { background: "var(--gradient-brand)" }
                  }
                )
              ] })
            },
            item.to
          )),
          /* @__PURE__ */ jsxRuntimeExports.jsx("a", { href: "/#pricing", className: "text-foreground/70 transition-colors hover:text-foreground", children: "Pricing" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("a", { href: "#", className: "text-foreground/70 transition-colors hover:text-foreground", children: "Status" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "a",
          {
            href: "/#pricing",
            className: "flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-brand-foreground transition-all hover:scale-[1.04] hover:shadow-[var(--shadow-brand)]",
            style: { background: "var(--gradient-brand)", boxShadow: "var(--shadow-brand)" },
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(ShoppingCart, { className: "h-4 w-4" }),
              "Purchase"
            ]
          }
        )
      ]
    }
  ) });
}
export {
  InteractiveBackground as I,
  PercLogo as P,
  SiteHeader as S,
  createLucideIcon as c
};
