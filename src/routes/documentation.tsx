import { createFileRoute } from "@tanstack/react-router";
import { Rocket, Settings, Code2, BookOpen, type LucideIcon } from "lucide-react";
import { InteractiveBackground } from "@/components/InteractiveBackground";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/documentation")({
  head: () => ({
    meta: [
      { title: "Documentation : perc.su" },
      { name: "description", content: "Get started with perc.su, installation, configuration, API reference and guides." },
      { property: "og:title", content: "Documentation : perc.su" },
      { property: "og:description", content: "Everything you need to get started with perc.su." },
    ],
  }),
  component: Docs,
});

type Card = { icon: LucideIcon; title: string; desc: string };

const cards: Card[] = [
  { icon: Rocket, title: "Quick Start", desc: "Install and run perc.su in under a minute for the retards." },
  { icon: Settings, title: "Configuration", desc: "Tune every option to match your nigga thoughts." },
  { icon: Code2, title: "API Reference", desc: "Complete list of methods, hooks and events." },
  { icon: BookOpen, title: "Guides & FAQ", desc: "Common issues and sulitunituns." },
];

function Docs() {
  return (
    <div className="relative min-h-screen text-foreground">
      <InteractiveBackground />
      <SiteHeader />

      <main className="relative mx-auto max-w-7xl px-6 py-20 md:py-28">
        <div className="mx-auto max-w-3xl text-center">
          <span
            className="inline-block rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-widest animate-fade-in-up"
            style={{
              borderColor: "var(--brand-soft)",
              background: "color-mix(in oklab, var(--brand-soft) 30%, transparent)",
              color: "var(--brand)",
            }}
          >
            Docs
          </span>
          <h1
            className="mt-5 bg-clip-text text-5xl font-extrabold tracking-tight text-transparent md:text-6xl animate-fade-in-up"
            style={{
              backgroundImage:
                "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))",
              animationDelay: "0.1s",
            }}
          >
            Everything you need to get started
          </h1>
          <p
            className="mt-5 text-lg text-foreground/70 animate-fade-in-up"
            style={{ animationDelay: "0.2s" }}
          >
            Browse the documentation for installation, configuration, and the full API.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c, i) => {
            const Icon = c.icon;
            return (
              <a
                key={c.title}
                href="#"
                className="group relative overflow-hidden rounded-2xl border bg-card/70 p-6 backdrop-blur-md transition-all hover:-translate-y-1 hover:shadow-[var(--shadow-brand)] animate-fade-in-up"
                style={{
                  borderColor: "var(--border)",
                  animationDelay: `${0.3 + i * 0.1}s`,
                }}
              >
                {/* gradient ring on hover */}
                <span
                  className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity group-hover:opacity-100"
                  style={{
                    background:
                      "linear-gradient(135deg, oklch(0.78 0.16 295 / 0.18), transparent 60%)",
                  }}
                />
                <div
                  className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl text-brand-foreground transition-transform group-hover:scale-110 group-hover:rotate-3"
                  style={{ background: "var(--gradient-brand)", boxShadow: "var(--shadow-brand)" }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold tracking-tight">{c.title}</h3>
                <p className="mt-2 text-sm text-foreground/65">{c.desc}</p>
                <div
                  className="mt-5 inline-flex items-center gap-1 text-sm font-semibold opacity-70 transition-all group-hover:gap-2 group-hover:opacity-100"
                  style={{ color: "var(--brand)" }}
                >
                  Explore →
                </div>
              </a>
            );
          })}
        </div>
      </main>
    </div>
  );
}
