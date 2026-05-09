import { createFileRoute } from "@tanstack/react-router";
import { Download, Check } from "lucide-react";
import { useRef, useState } from "react";
import { InteractiveBackground } from "@/components/InteractiveBackground";
import { SiteHeader } from "@/components/SiteHeader";
import { PercLogo } from "@/components/PercLogo";
import { ExecutorShowcase } from "@/components/ExecutorShowcase";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import tikiTikiUrl from "@/assets/tiki-tiki.mp3";

const DISCORD_URL = "https://discord.gg/xazVu6AGe6";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "perc.su" },
      { name: "description", content: "perc.su offers premium executors built for performance, undetected and lightweight." },
      { property: "og:title", content: "perc.su" },
      { property: "og:description", content: "The ultimate premium executor" },
    ],
  }),
  component: Index,
});

type Tier = {
  name: string;
  price: string;
  cadence: string;
  tagline: string;
  features: string[];
  cta: string;
  highlighted?: boolean;
};

const tiers: Tier[] = [
  {
    name: "Freemium",
    price: "$0",
    cadence: "forever",
    tagline: "you do key system, no card required.",
    features: ["The basic executor", "Probably maybe support if ur lucky", "You gotta do key system yourself"],
    cta: "Get a Key!",
  },
  {
    name: "Premium",
    price: "$9.99",
    cadence: "per month",
    tagline: "Unlock the full suite with priority support.",
    features: ["Everything in Freemium", "You avoid Key System", "Probably maybe better support"],
    cta: "Get Premium",
    highlighted: true,
  },
];

function Index() {
  const pricing = useScrollReveal<HTMLDivElement>();
  const cards = useScrollReveal<HTMLDivElement>();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [logoBounce, setLogoBounce] = useState(0);

  const handleLogoClick = () => {
    clickCountRef.current += 1;
    setLogoBounce((b) => b + 1);
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      clickCountRef.current = 0;
    }, 2000);

    if (clickCountRef.current >= 12) {
      clickCountRef.current = 0;
      if (!audioRef.current) {
        audioRef.current = new Audio(tikiTikiUrl);
      }
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => {});
    }
  };

  return (
    <div className="relative min-h-screen text-foreground">
      <InteractiveBackground />
      <SiteHeader />

      <main className="relative mx-auto flex min-h-[calc(100vh-80px)] max-w-7xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-20">
        {/* Floating logo with halo */}
        <div className="relative mb-8 sm:mb-10">
          <div
            className="absolute inset-0 -z-10 animate-pulse-glow rounded-full blur-3xl"
            style={{ background: "var(--gradient-brand)", opacity: 0.55 }}
          />
          <button
            type="button"
            onClick={handleLogoClick}
            aria-label="perc.su logo"
            className="group relative cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand)]"
          >
            <PercLogo
              key={logoBounce}
              className="h-24 w-24 animate-float-slow drop-shadow-[0_10px_40px_oklch(0.60_0.24_312/0.55)] transition-transform duration-200 group-hover:scale-105 group-active:scale-95 sm:h-36 sm:w-36"
            />
          </button>
        </div>

        <h1
          className="bg-clip-text pb-3 text-6xl font-extrabold leading-[1.05] tracking-tight text-transparent sm:text-7xl md:text-9xl animate-fade-in-up"
          style={{
            backgroundImage:
              "linear-gradient(90deg, oklch(0.85 0.12 295), oklch(0.72 0.22 305), oklch(0.85 0.12 295))",
            backgroundSize: "200% 100%",
            animation: "gradient-shift 8s ease infinite, fade-in-up 0.7s ease-out both",
          }}
        >
          perc.su
        </h1>

        <p
          className="mt-5 max-w-xl text-base text-foreground/70 sm:mt-6 sm:text-lg md:text-xl animate-fade-in-up"
          style={{ animationDelay: "0.15s" }}
        >
          the ultimate premium executor, engineered by niggers and made for niggers.
        </p>

        <div
          className="mt-12 flex flex-col gap-4 sm:flex-row animate-fade-in-up"
          style={{ animationDelay: "0.3s" }}
        >
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-center gap-2 rounded-full px-9 py-3.5 text-base font-semibold text-brand-foreground transition-all hover:-translate-y-0.5 hover:scale-[1.03]"
            style={{ background: "var(--gradient-brand)", boxShadow: "var(--shadow-brand)" }}
          >
            <Download className="h-4 w-4 transition-transform group-hover:translate-y-0.5" />
            Download Now
          </a>
        </div>

      </main>

      <ExecutorShowcase />

      {/* Pricing */}
      <section id="pricing" className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
        <div
          ref={pricing.ref}
          className="mx-auto max-w-2xl text-center transition-all duration-700 ease-out"
          style={{
            opacity: pricing.visible ? 1 : 0,
            transform: pricing.visible ? "translateY(0)" : "translateY(28px)",
          }}
        >
          <span
            className="inline-block rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-widest sm:text-xs"
            style={{
              borderColor: "var(--brand-soft)",
              background: "color-mix(in oklab, var(--brand-soft) 30%, transparent)",
              color: "var(--brand)",
            }}
          >
            Pricing
          </span>
          <h2
            className="mt-4 bg-clip-text pb-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-transparent sm:text-4xl md:text-5xl"
            style={{
              backgroundImage: "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))",
            }}
          >
            good and, honest pricing
          </h2>
          <p className="mt-4 text-foreground/65">
            Start on Freemium, bro cant buy it. Pricing is not finalised and may change.
          </p>
        </div>

        <div
          ref={cards.ref}
          className="mx-auto mt-10 grid max-w-4xl grid-cols-1 gap-5 sm:mt-14 sm:gap-6 md:grid-cols-2"
        >
          {tiers.map((t, i) => (
            <div
              key={t.name}
              className="group relative overflow-hidden rounded-2xl border bg-card/60 p-6 backdrop-blur-md transition-all duration-700 ease-out hover:-translate-y-1 hover:shadow-[var(--shadow-brand)] sm:p-7"
              style={{
                borderColor: t.highlighted ? "color-mix(in oklab, var(--brand) 60%, transparent)" : "var(--border)",
                opacity: cards.visible ? 1 : 0,
                transform: cards.visible ? "translateY(0)" : "translateY(36px)",
                transitionDelay: `${i * 120}ms`,
              }}
            >
              {t.highlighted && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 rounded-2xl opacity-60"
                  style={{
                    background:
                      "linear-gradient(135deg, oklch(0.78 0.18 295 / 0.18), transparent 60%)",
                  }}
                />
              )}
              {t.highlighted && (
                <div
                  className="absolute right-4 top-4 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-brand-foreground"
                  style={{ background: "var(--gradient-brand)" }}
                >
                  Most popular
                </div>
              )}
              <h3 className="text-xl font-bold tracking-tight">{t.name}</h3>
              <p className="mt-1 text-sm text-foreground/60">{t.tagline}</p>
              <div className="mt-6 flex items-baseline gap-1">
                <span
                  className="bg-clip-text pb-1 text-5xl font-extrabold leading-[1.1] text-transparent"
                  style={{ backgroundImage: "var(--gradient-brand)" }}
                >
                  {t.price}
                </span>
                <span className="text-sm text-foreground/55">/ {t.cadence}</span>
              </div>
              <ul className="mt-6 space-y-2.5">
                {t.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-foreground/80">
                    <Check className="mt-0.5 h-4 w-4 flex-none" style={{ color: "var(--brand)" }} />
                    {f}
                  </li>
                ))}
              </ul>
              <a
                href={DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="relative mt-7 flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-all hover:-translate-y-0.5"
                style={
                  t.highlighted
                    ? { background: "var(--gradient-brand)", color: "var(--brand-foreground)", boxShadow: "var(--shadow-brand)" }
                    : { border: "1px solid var(--border)", background: "color-mix(in oklab, var(--card) 70%, transparent)", color: "var(--foreground)" }
                }
              >
                {t.cta}
              </a>
            </div>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-foreground/45">
          pricing nigger page is a work in progress.
        </p>
      </section>
    </div>
  );
}
