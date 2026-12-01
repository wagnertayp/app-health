import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useOctoVoice } from "@/hooks/use-octo-voice";
import type { OrbState } from "@/components/ui/thinking-orbs";
import { OctoVoicePanel } from "./voice-panel";
import { OctoLauncher } from "./launcher";

type Voice = ReturnType<typeof useOctoVoice>;
type Ctx = { voice: Voice; open: boolean; openPanel: () => void; closePanel: () => void; minimizePanel: () => void };
const OctoCtx = createContext<Ctx | null>(null);

export function useOctoAssistant() {
  const c = useContext(OctoCtx);
  if (!c) throw new Error("useOctoAssistant must be used inside OctoAssistantProvider");
  return c;
}

export const STATE_LABEL: Record<Voice["state"], string> = {
  idle: "Desconectado",
  connecting: "Conectando",
  listening: "Ouvindo",
  thinking: "Pensando",
  speaking: "Falando",
  error: "Erro",
};

export function orbFor(state: Voice["state"], muted: boolean): OrbState {
  if (state === "connecting") return "working";
  if (state === "listening") return muted ? "shaping" : "listening";
  if (state === "thinking") return "solving";
  if (state === "speaking") return "composing";
  return "shaping";
}

export const fmtElapsed = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function OctoAssistantProvider({ children }: { children: ReactNode }) {
  const voice = useOctoVoice();
  const [open, setOpen] = useState(false);
  const disconnectRef = voice.disconnect;
  const openPanel = useCallback(() => setOpen(true), []);
  const closePanel = useCallback(() => { disconnectRef(); setOpen(false); }, [disconnectRef]);
  const minimizePanel = useCallback(() => setOpen(false), []);
  return (
    <OctoCtx.Provider value={{ voice, open, openPanel, closePanel, minimizePanel }}>
      {children}
      <OctoLauncher />
      <OctoVoicePanel />
    </OctoCtx.Provider>
  );
}
