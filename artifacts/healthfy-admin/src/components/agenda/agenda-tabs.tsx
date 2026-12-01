import { Link, useLocation } from "wouter";
import { CalendarDays, Columns3, Video } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/agenda", label: "Compromissos", icon: CalendarDays, match: (p: string) => p === "/agenda" || p === "/multi-agenda" },
  { href: "/agenda/kanban", label: "Kanban", icon: Columns3, match: (p: string) => p === "/agenda/kanban" },
  { href: "/agenda/reunioes", label: "Reuniões online", icon: Video, match: (p: string) => p === "/agenda/reunioes" },
];

export function AgendaTabs() {
  const [p] = useLocation();
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b" aria-label="Seções da agenda">
      {TABS.map((t) => {
        const active = t.match(p);
        return (
          <Link
            key={t.href}
            href={t.href}
            data-testid={`tab-agenda-${t.href.split("/").pop()}`}
            className={cn(
              "relative -mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-[13px] font-medium transition-colors",
              active ? "border-[hsl(158_52%_40%)] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
