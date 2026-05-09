import { useEffect, useRef } from "react";

export function InteractiveBackground() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined") return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let raf = 0;
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;

    const onMove = (e: PointerEvent) => {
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

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{
        background: "var(--gradient-bg)",
        ["--mx" as string]: "50vw",
        ["--my" as string]: "30vh",
      }}
    >
      {/* Aurora blobs */}
      <div
        className="absolute -top-40 -left-32 h-[42rem] w-[42rem] rounded-full blur-3xl opacity-60 animate-aurora-drift"
        style={{
          background:
            "radial-gradient(circle at 30% 30%, oklch(0.78 0.18 300 / 0.55), transparent 65%)",
          animationDuration: "24s",
        }}
      />
      <div
        className="absolute top-1/3 -right-40 h-[36rem] w-[36rem] rounded-full blur-3xl opacity-50 animate-aurora-drift"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, oklch(0.72 0.20 315 / 0.5), transparent 65%)",
          animationDuration: "30s",
          animationDirection: "reverse",
        }}
      />
      <div
        className="absolute bottom-[-10rem] left-1/3 h-[34rem] w-[34rem] rounded-full blur-3xl opacity-50 animate-aurora-drift"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, oklch(0.88 0.10 290 / 0.55), transparent 65%)",
          animationDuration: "26s",
        }}
      />

      {/* Dotted grid with edge mask */}
      <div
        className="absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage:
            "radial-gradient(oklch(0.85 0.10 305 / 0.35) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          maskImage:
            "radial-gradient(ellipse at 50% 40%, black 35%, transparent 75%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at 50% 40%, black 35%, transparent 75%)",
        }}
      />

      {/* Mouse-reactive spotlight */}
      <div
        className="absolute inset-0 transition-opacity"
        style={{
          background:
            "radial-gradient(420px circle at var(--mx) var(--my), oklch(0.70 0.22 305 / 0.22), transparent 70%)",
        }}
      />
    </div>
  );
}
