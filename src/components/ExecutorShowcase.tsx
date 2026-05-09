import { useEffect, useRef, useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import executorImg from "@/assets/executor-preview.png";

type Hotspot = {
  /** percentage based positioning relative to the image */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  info: string;
};

const hotspots: Hotspot[] = [
  {
    x: 2.5,
    y: 13,
    w: 14.5,
    h: 82,
    label: "Sidebar",
    info: "Helpful sidebar menu made by opsec avostinks.",
  },
  {
    x: 18,
    y: 13,
    w: 81,
    h: 70,
    label: "Editor",
    info: "A Monaco Editor made to help you when you are using your scripts.",
  },
  {
    x: 47,
    y: 84,
    w: 25,
    h: 11,
    label: "Actions",
    info: "Fast Injection and Execution.",
  },
];

const BUBBLE_W = 240;
const BUBBLE_H = 84;

export function ExecutorShowcase() {
  const reveal = useScrollReveal<HTMLDivElement>();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [hover, setHover] = useState<{ spot: Hotspot; x: number; y: number } | null>(null);
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    setIsTouch(window.matchMedia("(hover: none)").matches);
  }, []);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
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

  const updateHover = (spot: Hotspot, clientX: number, clientY: number, container: HTMLElement) => {
    const r = container.getBoundingClientRect();
    setHover({ spot, x: clientX - r.left, y: clientY - r.top });
  };

  // Clamp bubble inside the image bounds
  const containerW = wrapRef.current?.clientWidth ?? 0;
  const containerH = wrapRef.current?.clientHeight ?? 0;
  let bubbleLeft = 0;
  let bubbleTop = 0;
  if (hover) {
    bubbleLeft = Math.min(Math.max(hover.x + 18, 8), Math.max(8, containerW - BUBBLE_W - 8));
    bubbleTop = Math.min(Math.max(hover.y + 18, 8), Math.max(8, containerH - BUBBLE_H - 8));
  }

  return (
    <section className="relative mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-24">
      <div
        ref={reveal.ref}
        className="mx-auto max-w-3xl text-center transition-all duration-700 ease-out"
        style={{
          opacity: reveal.visible ? 1 : 0,
          transform: reveal.visible ? "translateY(0)" : "translateY(28px)",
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
          Showcase
        </span>
        <h2
          className="mt-4 bg-clip-text pb-3 text-4xl font-extrabold leading-[1.1] tracking-tight text-transparent sm:text-5xl md:text-7xl"
          style={{
            backgroundImage: "linear-gradient(90deg, oklch(0.95 0.04 300), oklch(0.72 0.22 305))",
          }}
        >
          The Executor
        </h2>
        <p className="mt-4 px-2 text-sm text-foreground/65 sm:text-base">
          {isTouch
            ? "Tap on parts of the interface to learn more."
            : "Hover over the interface to explore. A polished, native experience built for speed."}
        </p>
      </div>

      <div
        className="relative mx-auto mt-8 max-w-5xl transition-all duration-700 ease-out sm:mt-12"
        style={{
          opacity: reveal.visible ? 1 : 0,
          transform: reveal.visible ? "translateY(0)" : "translateY(40px)",
          transitionDelay: "120ms",
          perspective: "1400px",
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-6 -z-10 rounded-[40px] blur-3xl sm:-inset-10"
          style={{ background: "var(--gradient-brand)", opacity: 0.25 }}
        />

        <div
          ref={wrapRef}
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          onClick={() => isTouch && setHover(null)}
          className="group relative overflow-hidden rounded-xl border bg-card/40 shadow-[var(--shadow-brand)] backdrop-blur-md sm:rounded-2xl"
          style={{
            borderColor: "color-mix(in oklab, var(--brand) 40%, transparent)",
            transform: isTouch ? undefined : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transformStyle: "preserve-3d",
            transition: "transform 200ms ease-out",
          }}
        >
          <img
            src={executorImg}
            alt="Percocet executor interface"
            draggable={false}
            className="block h-auto w-full select-none"
          />

          {hotspots.map((spot, i) => (
            <button
              key={i}
              type="button"
              onMouseEnter={(e) =>
                !isTouch && updateHover(spot, e.clientX, e.clientY, e.currentTarget.parentElement as HTMLDivElement)
              }
              onMouseMove={(e) =>
                !isTouch && updateHover(spot, e.clientX, e.clientY, e.currentTarget.parentElement as HTMLDivElement)
              }
              onClick={(e) => {
                if (!isTouch) return;
                e.stopPropagation();
                const r = (e.currentTarget.parentElement as HTMLDivElement).getBoundingClientRect();
                setHover({
                  spot,
                  x: r.width * (spot.x + spot.w / 2) / 100,
                  y: r.height * (spot.y + spot.h / 2) / 100,
                });
              }}
              className="absolute cursor-help rounded-md border border-transparent transition-all hover:border-[color:var(--brand)] hover:bg-[color:color-mix(in_oklab,var(--brand)_18%,transparent)]"
              style={{
                left: `${spot.x}%`,
                top: `${spot.y}%`,
                width: `${spot.w}%`,
                height: `${spot.h}%`,
              }}
              aria-label={spot.label}
            />
          ))}

          {hover && (
            <div
              className="pointer-events-none absolute z-10 flex items-start gap-2 rounded-lg border bg-card/95 p-3 text-left shadow-xl backdrop-blur-md animate-fade-in-up"
              style={{
                left: bubbleLeft,
                top: bubbleTop,
                width: BUBBLE_W,
                borderColor: "color-mix(in oklab, var(--brand) 50%, transparent)",
              }}
            >
              <HelpCircle className="mt-0.5 h-4 w-4 flex-none" style={{ color: "var(--brand)" }} />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--brand)" }}>
                  {hover.spot.label}
                </div>
                <div className="mt-1 text-xs text-foreground/85 sm:text-sm">{hover.spot.info}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export type { Hotspot };
export function _typeHelper(_: ReactNode) {}
