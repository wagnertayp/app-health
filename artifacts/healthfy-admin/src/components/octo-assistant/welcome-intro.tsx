import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ParticleTextEffect } from "@/components/ui/particle-text-effect";
import "./welcome-intro.css";

export const OCTO_INTRO_DURATION_MS = 6000;

/** Replays on each visit to the agents route, never on unrelated form updates. */
export function OctoWelcomeIntro() {
  const [visible, setVisible] = useState(true);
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVisible(false);
      if (event.key === "Tab") { event.preventDefault(); skipRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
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
      <ParticleTextEffect text="bem-vindo ao octo" className="h-full w-full object-contain" />
      <button ref={skipRef} type="button" onClick={() => setVisible(false)} className="absolute bottom-12 right-6 rounded-full border border-white/25 px-5 py-2 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:bottom-14 sm:right-10" data-testid="button-skip-octo-intro">
        Pular abertura
      </button>
      <div className="octo-welcome-progress" aria-hidden="true" />
    </section>,
    document.body,
  );
}
