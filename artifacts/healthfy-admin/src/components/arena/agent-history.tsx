import { getListArenaEventsQueryKey, useListArenaEvents } from "@workspace/api-client-react";
import { ErrorState, LoadingRows } from "@/components/kit";
import { relative } from "@/lib/format";
import { EVENT_ICON, clock, lookFor } from "./arena-look";

/** Live action history for one agent, polled every 2.5 s. */
export function AgentHistory({ agentKey }: { agentKey: string }) {
  const look = lookFor(agentKey);
  const params = { agentKey, limit: 60 };
  const events = useListArenaEvents(params, { query: { queryKey: getListArenaEventsQueryKey(params), refetchInterval: 2500 } });
  return (
    <section className="rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label="Histórico de ações">
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-3.5">
        <h3 className="font-semibold">Histórico de ações</h3>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />Ao vivo</span>
      </div>
      <div className="max-h-[620px] overflow-y-auto px-5 py-4" data-testid="list-arena-events">
        {events.isLoading ? <LoadingRows rows={4} /> : events.isError ? <ErrorState error={events.error} onRetry={() => events.refetch()} /> : !events.data?.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma ação registrada ainda.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-[hsl(var(--border))] pl-5">
            {events.data.map(ev => {
              const Icon = EVENT_ICON[ev.type];
              return (
                <li key={ev.id} className="relative">
                  <span className={`absolute -left-[31px] top-0 flex h-5 w-5 items-center justify-center rounded-full border bg-card ${ev.type === "error" ? "border-red-300 text-red-600" : "border-[hsl(var(--border))]"}`} style={ev.type === "error" ? undefined : { color: look.color }}>
                    <Icon className="h-3 w-3" />
                  </span>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold">{ev.title}</span>
                    <time className="num shrink-0 text-[11px] text-muted-foreground" dateTime={ev.createdAt} title={clock(ev.createdAt)}>{relative(ev.createdAt)}</time>
                  </div>
                  {ev.detail && <p className="mt-0.5 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">{ev.detail}</p>}
                  {ev.durationMs > 0 && <div className="num mt-0.5 text-[11px] text-muted-foreground">{ev.durationMs < 1000 ? `${ev.durationMs} ms` : `${(ev.durationMs / 1000).toFixed(1)} s`}</div>}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
