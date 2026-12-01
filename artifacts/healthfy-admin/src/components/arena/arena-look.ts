import type { ArenaAgent, ArenaEvent } from "@workspace/api-client-react";
import { AlertTriangle, ArrowDownLeft, Database, MessageSquareReply, SlidersHorizontal, Zap, type LucideIcon } from "lucide-react";
import type { WarpCard } from "@/components/ui/warp-carousel";
import liaArt from "@/assets/octo/arena-lia.webp";
import nicoArt from "@/assets/octo/arena-nico.webp";
import ottoArt from "@/assets/octo/arena-otto.webp";

export type Look = { art: string; color: string; soft: string; card: Omit<WarpCard, "title" | "value" | "footer"> };

/** Visual identity per agent; numbers on the cards come from the live overview. */
export const LOOK: Record<string, Look> = {
  lia: {
    art: liaArt, color: "#b45ce6", soft: "rgba(180, 92, 230, .12)",
    card: {
      detail: "ring", numeral: ["#ffd3f4", "#f2a3ff"], accent: "#ffb8f0", glow: "#c46cf0",
      mesh: ["#4c2d5f", "#3b2245", "#3e285b", "#33204f", "#381844", "#572571", "#644096", "#4f3688", "#8358f6", "#8d54f3", "#5e20ac", "#6e24b7", "#482e6d", "#261b48", "#825bf6", "#d48cff", "#d07bff", "#b359ff", "#2d1837", "#140a1b", "#2c1d66", "#3a2383", "#693bca", "#8b42ef", "#411c5b", "#300753", "#3b006e", "#500f79", "#7e31c1", "#9541f3", "#44245a", "#3f0c69", "#6f15b9", "#d17cff", "#e2a3ff", "#a668ff", "#4b2f60", "#4d2172", "#6819aa", "#9b48dc", "#965dc9", "#7745c4"],
    },
  },
  nico: {
    art: nicoArt, color: "#12a8c9", soft: "rgba(18, 168, 201, .12)",
    card: {
      detail: "wave", numeral: ["#3ad2ff", "#8cf6ff"], accent: "#7fe8ff", glow: "#12b0e8",
      mesh: ["#022852", "#031e3f", "#031934", "#021831", "#021b36", "#022246", "#022345", "#020e1e", "#01040f", "#000416", "#020b31", "#021c57", "#01172f", "#01010c", "#03001d", "#0a0f4c", "#112383", "#0b36af", "#021142", "#050b47", "#0c2e8f", "#165bd4", "#1675fd", "#167bff", "#03288e", "#0438af", "#0d66e7", "#107eec", "#30afff", "#71dcff", "#0356e8", "#0259ec", "#0945b0", "#001a49", "#3f7c9d", "#d4ffff", "#0365ff", "#0256ea", "#052a87", "#00001f", "#1f4c7b", "#9ee7ff"],
    },
  },
  otto: {
    art: ottoArt, color: "#4c4fe0", soft: "rgba(76, 79, 224, .12)",
    card: {
      detail: "cross", labels: ["Administrativo", "8", "∞"], numeral: ["#c9ccff", "#ffffff"], accent: "#a9b0ff", glow: "#5b63f0",
      mesh: ["#05061f", "#0b0f4a", "#161a78", "#06072a", "#1b1f8f", "#2a2fd0", "#0c0d3a", "#3a3ff0", "#5a55ff", "#140a3a", "#2b1d8a", "#6c63ff", "#030418", "#1a1f9a", "#8f8cff", "#04051a"],
    },
  },
};

export const lookFor = (key: string) => LOOK[key] ?? LOOK.lia!;

export const STATUS: Record<ArenaAgent["status"], { label: string; dot: string }> = {
  idle: { label: "Disponível", dot: "bg-emerald-500" },
  working: { label: "Trabalhando agora", dot: "bg-amber-400 animate-pulse" },
  error: { label: "Último pedido falhou", dot: "bg-red-500" },
  paused: { label: "Pausado", dot: "bg-zinc-400" },
};

export const QUICK: Record<string, string[]> = {
  lia: ["Quais compromissos temos nos próximos dias?", "Quais horários ainda estão livres para agendamento?", "Há algum conflito na agenda que eu deva remarcar?"],
  nico: ["Como está o funil do CRM hoje?", "Quais oportunidades devo priorizar agora?", "Sugira perguntas de qualificação para o próximo contato."],
  otto: ["Quais pendências administrativas temos hoje?", "Qual é o saldo de horas de cada cliente?", "Há invoices vencidas ou em rascunho?"],
};

export const EVENT_ICON: Record<ArenaEvent["type"], LucideIcon> = {
  request: ArrowDownLeft, lookup: Database, reply: MessageSquareReply, error: AlertTriangle, settings: SlidersHorizontal, action: Zap,
};

export const shortName = (name: string) => name.replace("Octo ", "");
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
