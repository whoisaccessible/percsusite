import { T as jsxRuntimeExports } from "./worker-entry-B9xRvkcZ.js";
import { c as createLucideIcon, I as InteractiveBackground, S as SiteHeader } from "./SiteHeader-YKnL7pTb.js";
import "node:events";
import "node:async_hooks";
import "node:stream/web";
import "node:stream";
import "./router-CzGhkmUN.js";
const __iconNode$3 = [
  ["path", { d: "M12 7v14", key: "1akyts" }],
  [
    "path",
    {
      d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
      key: "ruj8y"
    }
  ]
];
const BookOpen = createLucideIcon("book-open", __iconNode$3);
const __iconNode$2 = [
  ["path", { d: "m18 16 4-4-4-4", key: "1inbqp" }],
  ["path", { d: "m6 8-4 4 4 4", key: "15zrgr" }],
  ["path", { d: "m14.5 4-5 16", key: "e7oirm" }]
];
const CodeXml = createLucideIcon("code-xml", __iconNode$2);
const __iconNode$1 = [
  ["path", { d: "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5", key: "qeys4" }],
  [
    "path",
    {
      d: "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09",
      key: "u4xsad"
    }
  ],
  [
    "path",
    {
      d: "M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z",
      key: "676m9"
    }
  ],
  ["path", { d: "M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05", key: "92ym6u" }]
];
const Rocket = createLucideIcon("rocket", __iconNode$1);
const __iconNode = [
  [
    "path",
    {
      d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915",
      key: "1i5ecw"
    }
  ],
  ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }]
];
const Settings = createLucideIcon("settings", __iconNode);
const cards = [{
  icon: Rocket,
  title: "Quick Start",
  desc: "Install and run perc.su in under a minute for the retards."
}, {
  icon: Settings,
  title: "Configuration",
  desc: "Tune every option to match your nigga thoughts."
}, {
  icon: CodeXml,
  title: "API Reference",
  desc: "Complete list of methods, hooks and events."
}, {
  icon: BookOpen,
  title: "Guides & FAQ",
  desc: "Common issues and sulitunituns."
}];
function Docs() {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative min-h-screen text-foreground", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(InteractiveBackground, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsx(SiteHeader, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "relative mx-auto max-w-7xl px-6 py-20 md:py-28", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mx-auto max-w-3xl text-center", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "inline-block rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-widest animate-fade-in-up", style: {
          borderColor: "var(--brand-soft)",
          background: "color-mix(in oklab, var(--brand-soft) 30%, transparent)",
          color: "var(--brand)"
        }, children: "Docs" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { className: "mt-5 bg-clip-text text-5xl font-extrabold tracking-tight text-transparent md:text-6xl animate-fade-in-up", style: {
          backgroundImage: "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))",
          animationDelay: "0.1s"
        }, children: "Everything you need to get started" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-5 text-lg text-foreground/70 animate-fade-in-up", style: {
          animationDelay: "0.2s"
        }, children: "Browse the documentation for installation, configuration, and the full API." })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4", children: cards.map((c, i) => {
        const Icon = c.icon;
        return /* @__PURE__ */ jsxRuntimeExports.jsxs("a", { href: "#", className: "group relative overflow-hidden rounded-2xl border bg-card/70 p-6 backdrop-blur-md transition-all hover:-translate-y-1 hover:shadow-[var(--shadow-brand)] animate-fade-in-up", style: {
          borderColor: "var(--border)",
          animationDelay: `${0.3 + i * 0.1}s`
        }, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity group-hover:opacity-100", style: {
            background: "linear-gradient(135deg, oklch(0.78 0.16 295 / 0.18), transparent 60%)"
          } }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl text-brand-foreground transition-transform group-hover:scale-110 group-hover:rotate-3", style: {
            background: "var(--gradient-brand)",
            boxShadow: "var(--shadow-brand)"
          }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { className: "h-5 w-5" }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { className: "text-lg font-bold tracking-tight", children: c.title }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-2 text-sm text-foreground/65", children: c.desc }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mt-5 inline-flex items-center gap-1 text-sm font-semibold opacity-70 transition-all group-hover:gap-2 group-hover:opacity-100", style: {
            color: "var(--brand)"
          }, children: "Explore →" })
        ] }, c.title);
      }) })
    ] })
  ] });
}
export {
  Docs as component
};
