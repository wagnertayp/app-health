import type { Tone } from "@/components/kit";

export const DEMO_STATUS: Record<"draft" | "active" | "paused" | "connected" | "expired", { label: string; tone: Tone }> = {
  draft: { label: "Rascunho", tone: "neutral" },
  active: { label: "Ativo", tone: "blue" },
  paused: { label: "Pausado", tone: "amber" },
  connected: { label: "Conectado ao WhatsApp", tone: "green" },
  expired: { label: "Expirado", tone: "red" },
};
