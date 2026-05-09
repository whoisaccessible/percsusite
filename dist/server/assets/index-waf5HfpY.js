import { r as reactExports, T as jsxRuntimeExports } from "./worker-entry-B9xRvkcZ.js";
import { c as createLucideIcon, I as InteractiveBackground, S as SiteHeader, P as PercLogo } from "./SiteHeader-YKnL7pTb.js";
import "node:events";
import "node:async_hooks";
import "node:stream/web";
import "node:stream";
import "./router-CzGhkmUN.js";
const __iconNode$2 = [["path", { d: "M20 6 9 17l-5-5", key: "1gmf2c" }]];
const Check = createLucideIcon("check", __iconNode$2);
const __iconNode$1 = [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["path", { d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3", key: "1u773s" }],
  ["path", { d: "M12 17h.01", key: "p32p05" }]
];
const CircleQuestionMark = createLucideIcon("circle-question-mark", __iconNode$1);
const __iconNode = [
  ["path", { d: "M12 15V3", key: "m9g1x1" }],
  ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }],
  ["path", { d: "m7 10 5 5 5-5", key: "brsn70" }]
];
const Download = createLucideIcon("download", __iconNode);
function useScrollReveal(options = { threshold: 0.15 }) {
  const ref = reactExports.useRef(null);
  const [visible, setVisible] = reactExports.useState(false);
  reactExports.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          setVisible(true);
          obs.unobserve(e.target);
        }
      });
    }, options);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}
const executorImg = "/assets/executor-preview-f-s-osNX.png";
const hotspots = [
  {
    x: 2.5,
    y: 13,
    w: 14.5,
    h: 82,
    label: "Sidebar",
    info: "Helpful sidebar menu made by opsec avostinks."
  },
  {
    x: 18,
    y: 13,
    w: 81,
    h: 70,
    label: "Editor",
    info: "A Monaco Editor made to help you when you are using your scripts."
  },
  {
    x: 47,
    y: 84,
    w: 25,
    h: 11,
    label: "Actions",
    info: "Fast Injection and Execution."
  }
];
const BUBBLE_W = 240;
const BUBBLE_H = 84;
function ExecutorShowcase() {
  const reveal = useScrollReveal();
  const wrapRef = reactExports.useRef(null);
  const [tilt, setTilt] = reactExports.useState({ rx: 0, ry: 0 });
  const [hover, setHover] = reactExports.useState(null);
  const [isTouch, setIsTouch] = reactExports.useState(false);
  reactExports.useEffect(() => {
    setIsTouch(window.matchMedia("(hover: none)").matches);
  }, []);
  const onMove = (e) => {
    if (isTouch) return;
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setTilt({ rx: (0.5 - py) * 5, ry: (px - 0.5) * 6 });
  };
  const onLeave = () => {
    setTilt({ rx: 0, ry: 0 });
    setHover(null);
  };
  const updateHover = (spot, clientX, clientY, container) => {
    const r = container.getBoundingClientRect();
    setHover({ spot, x: clientX - r.left, y: clientY - r.top });
  };
  const containerW = wrapRef.current?.clientWidth ?? 0;
  const containerH = wrapRef.current?.clientHeight ?? 0;
  let bubbleLeft = 0;
  let bubbleTop = 0;
  if (hover) {
    bubbleLeft = Math.min(Math.max(hover.x + 18, 8), Math.max(8, containerW - BUBBLE_W - 8));
    bubbleTop = Math.min(Math.max(hover.y + 18, 8), Math.max(8, containerH - BUBBLE_H - 8));
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "relative mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-24", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "div",
      {
        ref: reveal.ref,
        className: "mx-auto max-w-3xl text-center transition-all duration-700 ease-out",
        style: {
          opacity: reveal.visible ? 1 : 0,
          transform: reveal.visible ? "translateY(0)" : "translateY(28px)"
        },
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "span",
            {
              className: "inline-block rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-widest sm:text-xs",
              style: {
                borderColor: "var(--brand-soft)",
                background: "color-mix(in oklab, var(--brand-soft) 30%, transparent)",
                color: "var(--brand)"
              },
              children: "Showcase"
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "h2",
            {
              className: "mt-4 bg-clip-text pb-3 text-4xl font-extrabold leading-[1.1] tracking-tight text-transparent sm:text-5xl md:text-7xl",
              style: {
                backgroundImage: "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))"
              },
              children: "The Executor"
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-4 px-2 text-sm text-foreground/65 sm:text-base", children: isTouch ? "Tap on parts of the interface to learn more." : "Hover over the interface to explore. A polished, native experience built for speed." })
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "div",
      {
        className: "relative mx-auto mt-8 max-w-5xl transition-all duration-700 ease-out sm:mt-12",
        style: {
          opacity: reveal.visible ? 1 : 0,
          transform: reveal.visible ? "translateY(0)" : "translateY(40px)",
          transitionDelay: "120ms",
          perspective: "1400px"
        },
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "div",
            {
              "aria-hidden": true,
              className: "pointer-events-none absolute -inset-6 -z-10 rounded-[40px] blur-3xl sm:-inset-10",
              style: { background: "var(--gradient-brand)", opacity: 0.25 }
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsxs(
            "div",
            {
              ref: wrapRef,
              onMouseMove: onMove,
              onMouseLeave: onLeave,
              onClick: () => isTouch && setHover(null),
              className: "group relative overflow-hidden rounded-xl border bg-card/40 shadow-[var(--shadow-brand)] backdrop-blur-md sm:rounded-2xl",
              style: {
                borderColor: "color-mix(in oklab, var(--brand) 40%, transparent)",
                transform: isTouch ? void 0 : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                transformStyle: "preserve-3d",
                transition: "transform 200ms ease-out"
              },
              children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "img",
                  {
                    src: executorImg,
                    alt: "Percocet executor interface",
                    draggable: false,
                    className: "block h-auto w-full select-none"
                  }
                ),
                hotspots.map((spot, i) => /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "button",
                  {
                    type: "button",
                    onMouseEnter: (e) => !isTouch && updateHover(spot, e.clientX, e.clientY, e.currentTarget.parentElement),
                    onMouseMove: (e) => !isTouch && updateHover(spot, e.clientX, e.clientY, e.currentTarget.parentElement),
                    onClick: (e) => {
                      if (!isTouch) return;
                      e.stopPropagation();
                      const r = e.currentTarget.parentElement.getBoundingClientRect();
                      setHover({
                        spot,
                        x: r.width * (spot.x + spot.w / 2) / 100,
                        y: r.height * (spot.y + spot.h / 2) / 100
                      });
                    },
                    className: "absolute cursor-help rounded-md border border-transparent transition-all hover:border-[color:var(--brand)] hover:bg-[color:color-mix(in_oklab,var(--brand)_18%,transparent)]",
                    style: {
                      left: `${spot.x}%`,
                      top: `${spot.y}%`,
                      width: `${spot.w}%`,
                      height: `${spot.h}%`
                    },
                    "aria-label": spot.label
                  },
                  i
                )),
                hover && /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "div",
                  {
                    className: "pointer-events-none absolute z-10 flex items-start gap-2 rounded-lg border bg-card/95 p-3 text-left shadow-xl backdrop-blur-md animate-fade-in-up",
                    style: {
                      left: bubbleLeft,
                      top: bubbleTop,
                      width: BUBBLE_W,
                      borderColor: "color-mix(in oklab, var(--brand) 50%, transparent)"
                    },
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx(CircleQuestionMark, { className: "mt-0.5 h-4 w-4 flex-none", style: { color: "var(--brand)" } }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "text-xs font-bold uppercase tracking-wider", style: { color: "var(--brand)" }, children: hover.spot.label }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mt-1 text-xs text-foreground/85 sm:text-sm", children: hover.spot.info })
                      ] })
                    ]
                  }
                )
              ]
            }
          )
        ]
      }
    )
  ] });
}
const tikiTikiUrl = "/assets/tiki-tiki-ki8Y1tVl.mp3";
const DISCORD_URL = "https://discord.gg/xazVu6AGe6";
const tiers = [{
  name: "Freemium",
  price: "$0",
  cadence: "forever",
  tagline: "you do key system, no card required.",
  features: ["The basic executor", "Probably maybe support if ur lucky", "You gotta do key system yourself"],
  cta: "Get a Key!"
}, {
  name: "Premium",
  price: "$9.99",
  cadence: "per month",
  tagline: "Unlock the full suite with priority support.",
  features: ["Everything in Freemium", "You avoid Key System", "Probably maybe better support"],
  cta: "Get Premium",
  highlighted: true
}];
function Index() {
  const pricing = useScrollReveal();
  const cards = useScrollReveal();
  const audioRef = reactExports.useRef(null);
  const clickCountRef = reactExports.useRef(0);
  const clickTimerRef = reactExports.useRef(null);
  const [logoBounce, setLogoBounce] = reactExports.useState(0);
  const handleLogoClick = () => {
    clickCountRef.current += 1;
    setLogoBounce((b) => b + 1);
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      clickCountRef.current = 0;
    }, 2e3);
    if (clickCountRef.current >= 12) {
      clickCountRef.current = 0;
      if (!audioRef.current) {
        audioRef.current = new Audio(tikiTikiUrl);
      }
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => {
      });
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative min-h-screen text-foreground", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(InteractiveBackground, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsx(SiteHeader, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "relative mx-auto flex min-h-[calc(100vh-80px)] max-w-7xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-20", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative mb-8 sm:mb-10", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "absolute inset-0 -z-10 animate-pulse-glow rounded-full blur-3xl", style: {
          background: "var(--gradient-brand)",
          opacity: 0.55
        } }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", onClick: handleLogoClick, "aria-label": "perc.su logo", className: "group relative cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand)]", children: /* @__PURE__ */ jsxRuntimeExports.jsx(PercLogo, { className: "h-24 w-24 animate-float-slow drop-shadow-[0_10px_40px_oklch(0.60_0.24_312/0.55)] transition-transform duration-200 group-hover:scale-105 group-active:scale-95 sm:h-36 sm:w-36" }, logoBounce) })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { className: "bg-clip-text pb-3 text-6xl font-extrabold leading-[1.05] tracking-tight text-transparent sm:text-7xl md:text-9xl animate-fade-in-up", style: {
        backgroundImage: "linear-gradient(90deg, oklch(0.85 0.12 295), oklch(0.72 0.22 305), oklch(0.85 0.12 295))",
        backgroundSize: "200% 100%",
        animation: "gradient-shift 8s ease infinite, fade-in-up 0.7s ease-out both"
      }, children: "perc.su" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-5 max-w-xl text-base text-foreground/70 sm:mt-6 sm:text-lg md:text-xl animate-fade-in-up", style: {
        animationDelay: "0.15s"
      }, children: "the ultimate premium executor, engineered by niggers and made for niggers." }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mt-12 flex flex-col gap-4 sm:flex-row animate-fade-in-up", style: {
        animationDelay: "0.3s"
      }, children: /* @__PURE__ */ jsxRuntimeExports.jsxs("a", { href: DISCORD_URL, target: "_blank", rel: "noopener noreferrer", className: "group flex items-center justify-center gap-2 rounded-full px-9 py-3.5 text-base font-semibold text-brand-foreground transition-all hover:-translate-y-0.5 hover:scale-[1.03]", style: {
        background: "var(--gradient-brand)",
        boxShadow: "var(--shadow-brand)"
      }, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Download, { className: "h-4 w-4 transition-transform group-hover:translate-y-0.5" }),
        "Download Now"
      ] }) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(ExecutorShowcase, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { id: "pricing", className: "relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: pricing.ref, className: "mx-auto max-w-2xl text-center transition-all duration-700 ease-out", style: {
        opacity: pricing.visible ? 1 : 0,
        transform: pricing.visible ? "translateY(0)" : "translateY(28px)"
      }, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "inline-block rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-widest sm:text-xs", style: {
          borderColor: "var(--brand-soft)",
          background: "color-mix(in oklab, var(--brand-soft) 30%, transparent)",
          color: "var(--brand)"
        }, children: "Pricing" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "mt-4 bg-clip-text pb-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-transparent sm:text-4xl md:text-5xl", style: {
          backgroundImage: "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))"
        }, children: "good and, honest pricing" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-4 text-foreground/65", children: "Start on Freemium, bro cant buy it. Pricing is not finalised and may change." })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { ref: cards.ref, className: "mx-auto mt-10 grid max-w-4xl grid-cols-1 gap-5 sm:mt-14 sm:gap-6 md:grid-cols-2", children: tiers.map((t, i) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "group relative overflow-hidden rounded-2xl border bg-card/60 p-6 backdrop-blur-md transition-all duration-700 ease-out hover:-translate-y-1 hover:shadow-[var(--shadow-brand)] sm:p-7", style: {
        borderColor: t.highlighted ? "color-mix(in oklab, var(--brand) 60%, transparent)" : "var(--border)",
        opacity: cards.visible ? 1 : 0,
        transform: cards.visible ? "translateY(0)" : "translateY(36px)",
        transitionDelay: `${i * 120}ms`
      }, children: [
        t.highlighted && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { "aria-hidden": true, className: "pointer-events-none absolute inset-0 rounded-2xl opacity-60", style: {
          background: "linear-gradient(135deg, oklch(0.78 0.18 295 / 0.18), transparent 60%)"
        } }),
        t.highlighted && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "absolute right-4 top-4 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-brand-foreground", style: {
          background: "var(--gradient-brand)"
        }, children: "Most popular" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { className: "text-xl font-bold tracking-tight", children: t.name }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-1 text-sm text-foreground/60", children: t.tagline }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-6 flex items-baseline gap-1", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "bg-clip-text pb-1 text-5xl font-extrabold leading-[1.1] text-transparent", style: {
            backgroundImage: "var(--gradient-brand)"
          }, children: t.price }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-sm text-foreground/55", children: [
            "/ ",
            t.cadence
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "mt-6 space-y-2.5", children: t.features.map((f) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "flex items-start gap-2 text-sm text-foreground/80", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { className: "mt-0.5 h-4 w-4 flex-none", style: {
            color: "var(--brand)"
          } }),
          f
        ] }, f)) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("a", { href: DISCORD_URL, target: "_blank", rel: "noopener noreferrer", className: "relative mt-7 flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-all hover:-translate-y-0.5", style: t.highlighted ? {
          background: "var(--gradient-brand)",
          color: "var(--brand-foreground)",
          boxShadow: "var(--shadow-brand)"
        } : {
          border: "1px solid var(--border)",
          background: "color-mix(in oklab, var(--card) 70%, transparent)",
          color: "var(--foreground)"
        }, children: t.cta })
      ] }, t.name)) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-10 text-center text-xs text-foreground/45", children: "pricing nigger page is a work in progress." })
    ] })
  ] });
}
export {
  Index as component
};
