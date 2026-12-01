import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import {
  getGetArenaAgentSettingsQueryKey, getGetArenaOverviewQueryKey, getListArenaEventsQueryKey,
  useGetArenaAgentSettings, useUpdateArenaAgentSettings, type ArenaAgentSettingsInput, type ArenaAgentSettingsInputVoice,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, Field, LoadingRows, Segmented } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg, relative } from "@/lib/format";

/** OpenAI speech voices, described in Portuguese so the admin can pick by sound. */
const VOICES: { value: ArenaAgentSettingsInputVoice; label: string }[] = [
  { value: "coral", label: "Coral · calorosa e clara" },
  { value: "nova", label: "Nova · leve e animada" },
  { value: "shimmer", label: "Shimmer · suave" },
  { value: "sage", label: "Sage · calma e ponderada" },
  { value: "ballad", label: "Ballad · expressiva" },
  { value: "ash", label: "Ash · firme e confiante" },
  { value: "verse", label: "Verse · versátil" },
  { value: "alloy", label: "Alloy · neutra" },
  { value: "echo", label: "Echo · grave e serena" },
  { value: "fable", label: "Fable · narradora" },
  { value: "onyx", label: "Onyx · grave e marcante" },
];

export function AgentSettings({ agentKey, name, color }: { agentKey: string; name: string; color: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const settings = useGetArenaAgentSettings(agentKey, { query: { queryKey: getGetArenaAgentSettingsQueryKey(agentKey) } });
  const save = useUpdateArenaAgentSettings();
  const [form, setForm] = useState<ArenaAgentSettingsInput | null>(null);

  useEffect(() => {
    if (!settings.data) return;
    setForm({
      enabled: settings.data.enabled,
      responseStyle: settings.data.responseStyle,
      extraInstructions: settings.data.extraInstructions,
      sources: settings.data.sources.filter(s => s.enabled).map(s => s.key),
      voice: settings.data.voice,
      autoSpeak: settings.data.autoSpeak,
    });
  }, [settings.data]);

  if (settings.isLoading || (!form && !settings.isError)) return <LoadingRows rows={4} />;
  if (settings.isError || !form) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;

  const saved = settings.data!;
  const dirty = form.voice !== saved.voice || form.autoSpeak !== saved.autoSpeak || form.enabled !== saved.enabled || form.responseStyle !== saved.responseStyle
    || form.extraInstructions.trim() !== saved.extraInstructions
    || form.sources.slice().sort().join() !== saved.sources.filter(s => s.enabled).map(s => s.key).sort().join();

  const toggleSource = (key: string, on: boolean) =>
    setForm({ ...form, sources: on ? [...new Set([...form.sources, key])] : form.sources.filter(s => s !== key) });

  const submit = () => save.mutate({ agentKey, data: form }, {
    onSuccess: (data) => {
      qc.setQueryData(getGetArenaAgentSettingsQueryKey(agentKey), data);
      void qc.invalidateQueries({ queryKey: getGetArenaOverviewQueryKey() });
      void qc.invalidateQueries({ queryKey: getListArenaEventsQueryKey({ agentKey, limit: 60 }) });
      toast({ title: "Configurações salvas", description: `${name} já responde com as novas regras.` });
    },
    onError: (e) => toast({ title: "Não foi possível salvar", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <div className="space-y-5" data-testid="form-arena-settings">
      <label className="flex items-center justify-between gap-4 rounded-xl border border-[hsl(var(--border))] p-4">
        <span>
          <span className="block text-sm font-semibold">Agente ativo</span>
          <span className="font-description block text-xs text-muted-foreground">Pausado, ele não responde a novos pedidos.</span>
        </span>
        <Switch checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} data-testid="switch-arena-enabled" />
      </label>

      <div>
        <div className="mb-1.5 text-xs font-medium text-foreground/80">Estilo das respostas</div>
        <Segmented
          value={form.responseStyle}
          onChange={(responseStyle) => setForm({ ...form, responseStyle })}
          options={[{ value: "objetiva", label: "Objetiva" }, { value: "detalhada", label: "Detalhada" }]}
          testId="seg-arena-style"
        />
      </div>

      <div className="space-y-3 rounded-xl border border-[hsl(var(--border))] p-4">
        <label className="flex items-center justify-between gap-4">
          <span>
            <span className="block text-sm font-semibold">Ler respostas em voz alta automaticamente</span>
            <span className="font-description block text-xs text-muted-foreground">Cada nova resposta toca assim que chega.</span>
          </span>
          <Switch checked={form.autoSpeak} onCheckedChange={(autoSpeak) => setForm({ ...form, autoSpeak })} data-testid="switch-arena-autospeak" />
        </label>
        <Field label="Voz">
          <select
            className="field w-full"
            value={form.voice}
            onChange={(e) => setForm({ ...form, voice: e.target.value as ArenaAgentSettingsInputVoice })}
            data-testid="select-arena-voice"
          >
            {VOICES.map(v => <option key={v.value} value={v.value}>{v.label}</option>)}
          </select>
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-foreground/80">Dados que pode consultar (somente leitura)</legend>
        <div className="space-y-2">
          {saved.sources.map(source => (
            <label key={source.key} className="flex cursor-pointer items-center gap-3 rounded-lg border border-[hsl(var(--border))] px-3 py-2.5 text-sm hover:bg-muted/50">
              <Checkbox checked={form.sources.includes(source.key)} onCheckedChange={(v) => toggleSource(source.key, v === true)} data-testid={`check-arena-source-${source.key}`} />
              {source.label}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Orientações extras" hint="Ex.: tom de voz, prioridades da semana. Não libera ações de escrita.">
        <Textarea
          rows={4}
          maxLength={2000}
          value={form.extraInstructions}
          onChange={(e) => setForm({ ...form, extraInstructions: e.target.value })}
          placeholder={`Como ${name} deve trabalhar…`}
          data-testid="input-arena-instructions"
        />
      </Field>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">{saved.updatedAt ? `Salvo ${relative(saved.updatedAt)}` : "Configuração padrão"}</span>
        <Button onClick={submit} disabled={!dirty || save.isPending} style={{ background: color }} className="text-white hover:opacity-90" data-testid="button-arena-save">
          {save.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}Salvar
        </Button>
      </div>
    </div>
  );
}
