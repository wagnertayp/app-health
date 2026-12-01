import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import liaArt from "@/assets/octo/arena-lia.webp";
import nicoArt from "@/assets/octo/arena-nico.webp";
import ottoArt from "@/assets/octo/arena-otto.webp";

/** Entry point from Agentes Octo to the live arena with Lia, Nico and Otto. */
export function ArenaLaunchCard() {
  return (
    <section aria-labelledby="arena-card-title" className="relative overflow-hidden rounded-2xl bg-[#05060d] p-5 text-white sm:p-6" data-testid="card-arena">
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(180,92,230,.28),transparent_70%)]" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 right-10 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(18,168,201,.25),transparent_70%)]" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex shrink-0 -space-x-5" aria-hidden>
          {[liaArt, nicoArt, ottoArt].map((src) => <img key={src} src={src} alt="" className="h-20 w-20 object-contain drop-shadow-lg" />)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[.18em] text-white/50">Família Octo · tempo real</div>
          <h2 id="arena-card-title" className="mt-1 text-xl font-semibold">Arena dos agentes</h2>
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/60">O Nico abre conversas, o Otto organiza a operação e a Lia cuida da sua agenda. Converse com cada um e acompanhe as ações ao vivo.</p>
        </div>
        <Link href="/agentes/arena" data-testid="link-open-arena" className="flex h-10 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#05060d] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
          Abrir arena<ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}
