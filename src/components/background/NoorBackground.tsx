import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { afterStartupReady } from "@/lib/startup";
import { InstantStars } from "./InstantStars";

const NoorStarfield = React.lazy(() => import("@/components/background/NoorStarfield"));

function useIsMobile() {
  const [mobile, setMobile] = React.useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return mobile;
}

export function NoorBackground() {
  const enable3D = useNoorStore((s) => s.prefs.enable3D);
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  const theme = useNoorStore((s) => s.prefs.theme);
  const transparent = useNoorStore((s) => s.prefs.transparentMode);
  const bgVibrancyBoost = useNoorStore((s) => s.prefs.bgVibrancyBoost ?? true);
  const [webglOk, setWebglOk] = React.useState(true);
  const isMobile = useIsMobile();
  // T5: Defer 3D starfield until browser is idle to avoid blocking LCP
  const [starfieldDeferred, setStarfieldDeferred] = React.useState(false);
  const [starsPainted, setStarsPainted] = React.useState(false);
  React.useLayoutEffect(() => { setStarsPainted(false); }, [enable3D, reduceMotion]);

  // Keep GPU probing and starfield work behind usable initial content, then idle.
  React.useEffect(() => {
    if (!enable3D || reduceMotion) return;
    const w = globalThis as typeof globalThis & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let active = true;
    let cancelScheduled: (() => void) | undefined;
    const prepareStarfield = () => {
      if (!active) return;
      try {
        const canvas = document.createElement("canvas");
        const gl2 = canvas.getContext("webgl2");
        const gl1 = gl2 ? null : canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
        setWebglOk(!!(gl2 || gl1));
        // The probe only asks whether WebGL works; give its GPU context back at once.
        try {
          (gl2 || gl1 as WebGLRenderingContext | null)?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
        } catch {
          // Nothing to give back.
        }
      } catch {
        setWebglOk(false);
      }
      setStarfieldDeferred(true);
    };
    const cancelWaiting = afterStartupReady(() => {
      if (typeof w.requestIdleCallback === "function") {
        // The moving stars fade in over the still ones within a second and a half.
        const id = w.requestIdleCallback(prepareStarfield, { timeout: 1500 });
        cancelScheduled = () => w.cancelIdleCallback?.(id);
      } else {
        const id = setTimeout(prepareStarfield, 1500);
        cancelScheduled = () => clearTimeout(id);
      }
    });
    return () => {
      active = false;
      cancelWaiting();
      cancelScheduled?.();
    };
  }, [enable3D, reduceMotion]);

  const petals = React.useMemo(() => {
    if (reduceMotion) return [];
    if (theme !== "roses") return [];
    const count = isMobile ? 8 : 14;
    return Array.from({ length: count }).map((_, i) => {
      const left = Math.random() * 100;
      const size = 8 + Math.random() * 14;
      const delay = Math.random() * 6;
      const duration = 8 + Math.random() * 6;
      return { i, left, size, delay, duration };
    });
  }, [reduceMotion, theme, isMobile]);

  return (
    <div className="athar-bg fixed inset-0 -z-10 pointer-events-none" aria-hidden="true">
      {/* Always-on gradient layer */}
      <div className="absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(900px 600px at 18% 10%, var(--bg-glow, var(--accent)), transparent 62%), radial-gradient(900px 650px at 82% 28%, var(--bg-glow-2, var(--accent-2)), transparent 60%), radial-gradient(900px 700px at 50% 120%, var(--bg-glow, var(--accent)), transparent 62%)",
            opacity: bgVibrancyBoost ? (transparent ? 0.35 : 0.22) : (transparent ? 0.22 : 0.14)
          }}
        />

        {/* Live blobs — reduced on mobile for performance */}
        <div className="absolute inset-0">
          <div
            className="athar-bg-blob"
            style={{
              width: isMobile ? 320 : 520,
              height: isMobile ? 320 : 520,
              left: "-10%",
              top: "-12%",
              background: "var(--bg-glow, var(--accent))",
              animation: reduceMotion ? undefined : "atharFloatA 14s ease-in-out infinite",
              contain: "layout style",
            }}
          />
          <div
            className="athar-bg-blob"
            style={{
              width: isMobile ? 380 : 620,
              height: isMobile ? 380 : 620,
              right: "-18%",
              top: "8%",
              background: "var(--bg-glow-2, var(--accent-2))",
              animation: reduceMotion ? undefined : "atharFloatB 18s ease-in-out infinite",
              contain: "layout style",
            }}
          />
          {!isMobile && (
            <div
              className="athar-bg-blob"
              style={{
                width: 680,
                height: 680,
                left: "15%",
                bottom: "-28%",
                background: "var(--bg-glow, var(--accent))",
                animation: reduceMotion ? undefined : "atharFloatA 22s ease-in-out infinite",
                contain: "layout style",
              }}
            />
          )}
        </div>

        {/* Fades toward --bg-deep, which every dark theme sets to true black
            while light themes leave it unset (it then defaults to their own
            --bg, so they keep a light bottom — a hardcoded near-black fade
            here used to wash فاتح/بستان/ورق/طين/جرة/الأندلس/سكينة dark).

            The curve is deliberately steep: the owner's reference is غابة
            reading "green → very dark → black" down the screen. A gentler
            ramp left the middle still clearly green and only the last few
            pixels dark, which is what made it feel washed out compared to
            how it used to look. Full opacity at the bottom, so it lands on
            real black rather than 98% of a tinted near-black. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, color-mix(in srgb, var(--bg-deep, var(--bg)) 0%, transparent) 0%, color-mix(in srgb, var(--bg-deep, var(--bg)) 22%, transparent) 24%, color-mix(in srgb, var(--bg-deep, var(--bg)) 62%, transparent) 52%, color-mix(in srgb, var(--bg-deep, var(--bg)) 90%, transparent) 78%, color-mix(in srgb, var(--bg-deep, var(--bg)) 100%, transparent) 100%)"
          }}
        />
      </div>

      {/* Roses petals overlay */}
      {petals.length ? (
        <div className="absolute inset-0 overflow-hidden">
          {petals.map((p) => (
            <div
              key={p.i}
              style={{
                position: "absolute",
                left: `${p.left}%`,
                top: -140,
                width: p.size,
                height: p.size * 1.4,
                borderRadius: "9999px",
                background: "var(--accent)",
                opacity: 0.35,
                filter: "blur(0.2px)",
                animation: `atharFall ${p.duration}s linear ${p.delay}s infinite`
              }}
            />
          ))}
        </div>
      ) : null}

      {/* The stars drift gently as the page scrolls (athar-stars-drift): a
          scroll-linked transform the compositor runs, so they move while the
          3D field holds still for a smooth scroll. */}
      <div className="athar-stars-drift">
        {/* Stars are visible on the first render, without moving GPU work onto startup. */}
        {enable3D && !reduceMotion ? (
          <InstantStars hidden={starsPainted} color={theme === "faham" ? "#dfe6f5" : undefined} />
        ) : null}

        {/* Keep the original 3D scene; blend it in only after its first real frame. */}
        {enable3D && !reduceMotion && webglOk && starfieldDeferred ? (
          <React.Suspense fallback={null}>
            <div className="absolute inset-0" style={{ opacity: starsPainted ? 1 : 0, transition: "opacity 350ms ease-out" }}>
              <NoorStarfield mobile={isMobile} color={theme === "faham" ? "#dfe6f5" : undefined} onReady={setStarsPainted} />
            </div>
          </React.Suspense>
        ) : null}
      </div>
    </div>
  );
}
