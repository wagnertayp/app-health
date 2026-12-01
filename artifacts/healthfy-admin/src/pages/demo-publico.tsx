import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, QrCode, Smartphone, Unplug } from "lucide-react";
import {
  getGetPublicArenaDemoQueryKey, useDisconnectPublicArenaDemo, useGetPublicArenaDemo, useGetPublicArenaDemoQrCode,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { errMsg, fmtDateTime, initials, usePageMeta } from "@/lib/format";

/** Brand colour derived from the company name, so every demo page looks like its own. */
function brandHue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/** Login-free page where a prospect connects their WhatsApp to the demo agent. */
export default function PublicDemoPage({ token }: { token: string }) {
  usePageMeta("Teste seu atendente no WhatsApp", "Conecte seu WhatsApp para conversar com o agente de demonstração.");
  const page = useGetPublicArenaDemo(token, {
    query: { queryKey: getGetPublicArenaDemoQueryKey(token), retry: false, refetchInterval: q => q.state.status === "error" ? false : 5000 },
  });
  const qrcode = useGetPublicArenaDemoQrCode();
  const disconnect = useDisconnectPublicArenaDemo();
  const [qr, setQr] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const status = page.data?.status;

  useEffect(() => { if (status === "connected") setQr(null); }, [status]);
  // QR codes from WhatsApp expire quickly; refresh while the visitor is still waiting.
  useEffect(() => {
    if (!qr || status !== "waiting") return;
    const timer = setTimeout(() => requestQr(), 40_000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qr, status]);

  const requestQr = () => qrcode.mutate({ token }, {
    onSuccess: r => { setQr(r.qrCodeBase64); setMessage(r.message); void page.refetch(); },
    onError: e => setMessage(errMsg(e)),
  });
  const leave = () => disconnect.mutate({ token }, {
    onSuccess: r => { setQr(null); setMessage(r.message); void page.refetch(); },
    onError: e => setMessage(errMsg(e)),
  });

  if (page.isLoading) {
    return <Shell><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></Shell>;
  }
  if (page.isError || !page.data) {
    return (
      <Shell>
        <div className="py-16 text-center" data-testid="status-demo-unavailable">
          <h1 className="text-2xl font-semibold">Link indisponível</h1>
          <p className="font-description mx-auto mt-2 max-w-sm text-sm text-muted-foreground">Este link de demonstração expirou ou foi revogado. Peça um novo link a quem enviou.</p>
        </div>
      </Shell>
    );
  }

  const demo = page.data;
  const hue = brandHue(demo.companyName);
  const brand = `hsl(${hue} 65% 42%)`;
  return (
    <Shell>
      <header className="flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold text-white" style={{ background: brand }} aria-hidden>{initials(demo.companyName)}</span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold" data-testid="text-demo-company">{demo.companyName}</h1>
          <p className="font-description text-sm text-muted-foreground">{demo.segment} · atendente virtual de demonstração</p>
        </div>
      </header>

      <div className="mt-6 rounded-3xl border p-6" style={{ borderColor: `hsl(${hue} 50% 85%)`, background: `hsl(${hue} 60% 98%)` }}>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4" style={{ color: brand }} />Seu WhatsApp</span>
          <span className="flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold" data-testid="text-demo-state">
            {demo.status === "connected" ? <><CheckCircle2 className="h-4 w-4 text-[hsl(160_60%_30%)]" />Conectado</>
              : demo.status === "unavailable" ? "Indisponível no momento"
              : <><Loader2 className="h-4 w-4 animate-spin" />Aguardando leitura</>}
          </span>
        </div>

        {demo.status === "connected" ? (
          <div className="mt-6 space-y-3 text-center">
            <p className="text-lg font-semibold">Pronto! Seu WhatsApp está conectado.</p>
            <p className="font-description text-sm text-muted-foreground">Peça para alguém mandar uma mensagem para este número: o atendente de {demo.companyName} responde automaticamente.</p>
            <Button variant="outline" onClick={leave} disabled={disconnect.isPending} data-testid="button-public-disconnect"><Unplug className="mr-1.5 h-4 w-4" />Desconectar meu WhatsApp</Button>
          </div>
        ) : demo.status === "unavailable" ? (
          <p className="font-description mt-6 text-center text-sm text-muted-foreground">A conexão com o WhatsApp não está disponível agora. Fale com quem enviou o link.</p>
        ) : (
          <div className="mt-6 grid items-center gap-6 sm:grid-cols-[1fr_auto]">
            <ol className="font-description list-decimal space-y-2 pl-5 text-sm">
              <li>Toque em “Mostrar QR code”.</li>
              <li>No celular, abra o WhatsApp e vá em <b>Aparelhos conectados</b>.</li>
              <li>Toque em <b>Conectar um aparelho</b> e aponte a câmera para o código.</li>
              <li>Depois, mande uma mensagem de outro número e veja o atendente responder.</li>
            </ol>
            <div className="flex flex-col items-center gap-3">
              {qr ? (
                <img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR code para conectar o WhatsApp" className="h-56 w-56 rounded-xl bg-white p-2" data-testid="img-public-qr" />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center rounded-xl border-2 border-dashed bg-white"><QrCode className="h-10 w-10 text-muted-foreground" /></div>
              )}
              <Button onClick={requestQr} disabled={qrcode.isPending} style={{ background: brand }} className="text-white hover:opacity-90" data-testid="button-public-qr">
                {qrcode.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{qr ? "Gerar novo QR code" : "Mostrar QR code"}
              </Button>
            </div>
          </div>
        )}
        {message && <p className="font-description mt-4 text-center text-sm text-muted-foreground" role="status">{message}</p>}
      </div>
      <p className="font-description mt-6 text-center text-xs text-muted-foreground">Link válido até {fmtDateTime(demo.linkExpiresAt)}. Demonstração preparada pela OCTO; o atendente usa apenas as informações cadastradas para o teste.</p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen bg-background px-4 py-10"><div className="mx-auto max-w-2xl">{children}</div></main>;
}
