import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ParticleTextEffect } from "@/components/ui/particle-text-effect";
import { OCTO_GLYPH_PATH, OCTO_LOGO_VIEWBOX, OCTO_WORDMARK_PATH } from "@/assets/octo/octo-logo-paths";
import octoMascotUrl from "@/assets/octo/octo-mascot.svg";
import { consumeArenaReturn } from "@/components/arena/arena-return";
import "./welcome-intro.css";

/** Keep in sync with the CSS timeline (`--octo-intro-duration`). */
export const OCTO_INTRO_DURATION_MS = 14000;
/** The particle greeting runs first; it unmounts once the brand scene covers it. */
const PARTICLE_ACT_MS = 4600;
/** Back copies stacked behind the mascot to give it physical depth. */
const DEPTH_LAYERS = [1, 2, 3, 4, 5, 6];

/** Replays on each visit to the agents route (except when coming back from the arena), never on unrelated form updates. */
export function OctoWelcomeIntro() {
  const [visible, setVisible] = useState(() => !consumeArenaReturn());
  const [particlesOn, setParticlesOn] = useState(true);
  const skipRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!visible) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById("root");
    const wasInert = root?.inert ?? false;
    const overflow = document.body.style.overflow;
    if (root) root.inert = true;
    document.body.style.overflow = "hidden";
    skipRef.current?.focus();
    const timer = window.setTimeout(() => setVisible(false), OCTO_INTRO_DURATION_MS);
    const particleTimer = window.setTimeout(() => setParticlesOn(false), PARTICLE_ACT_MS);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVisible(false);
      if (event.key === "Tab") { event.preventDefault(); skipRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(particleTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (root) root.inert = wasInert;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [visible]);

  if (!visible) return null;
  return createPortal(
    <section className="octo-welcome-intro" role="dialog" aria-modal="true" aria-labelledby="octo-welcome-title" data-testid="octo-welcome-intro">
      <h1 id="octo-welcome-title" className="sr-only">bem-vindo ao octo</h1>

      {particlesOn && (
        <div className="octo-intro-particles" aria-hidden="true">
          <ParticleTextEffect text="bem-vindo ao octo" className="h-full w-full object-contain" />
        </div>
      )}

      <div className="octo-intro-scene" aria-hidden="true">
        <div className="octo-intro-aurora" />
        <div className="octo-intro-rings"><span /><span /><span /></div>

        <svg className="octo-intro-logo" viewBox={OCTO_LOGO_VIEWBOX} role="presentation">
          <path className="octo-intro-glyph" d={OCTO_GLYPH_PATH} pathLength={1} fillRule="evenodd" />
          <path className="octo-intro-wordmark" d={OCTO_WORDMARK_PATH} fillRule="evenodd" />
        </svg>

        <div className="octo-intro-stage">
          <div className="octo-intro-shadow" />
          <div className="octo-intro-mascot">
            {DEPTH_LAYERS.map(layer => (
              <img key={layer} src={octoMascotUrl} alt="" draggable={false} className="octo-intro-depth" style={{ ["--layer" as string]: layer }} />
            ))}
            <img src={octoMascotUrl} alt="" draggable={false} className="octo-intro-face" />
            <div className="octo-intro-sheen" style={{ WebkitMaskImage: `url("${octoMascotUrl}")`, maskImage: `url("${octoMascotUrl}")` }} />
          </div>
        </div>

        <p className="octo-intro-caption">bem-vindo ao octo</p>
      </div>

      <button ref={skipRef} type="button" onClick={() => setVisible(false)} className="absolute bottom-12 right-6 z-10 rounded-full border border-white/30 bg-black/20 px-5 py-2 text-sm text-white/80 backdrop-blur transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 sm:bottom-14 sm:right-10" data-testid="button-skip-octo-intro">
        Pular abertura
      </button>
      <div className="octo-welcome-progress" aria-hidden="true" />
    </section>,
    document.body,
  );
}
