import { type ComponentType, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { Shell } from '@/components/shell';
import { AuthGate, useIsAdmin } from '@/components/auth-gate';
import { AccessDenied } from '@/components/access-denied';
import Usuarios from '@/pages/usuarios';
import MinhaConta from '@/pages/minha-conta';
import StaffDashboard from '@/pages/staff-dashboard';
import StaffHoras from '@/pages/staff-horas';
import { OctoAssistantProvider } from '@/components/octo-assistant/provider';
import FinanceHome from '@/pages/finance-home';
import Dashboard from '@/pages/dashboard';
import Crm from '@/pages/crm';
import Clientes from '@/pages/clientes';
import Projetos from '@/pages/projetos';
import ProjetoDetail from '@/pages/projeto-detail';
import Financeiro from '@/pages/financeiro';
import Invoices from '@/pages/invoices';
import Contratos from '@/pages/contratos';
import InvoiceNew from '@/pages/invoice-new';
import InvoiceDetail from '@/pages/invoice-detail';
import Produtos from '@/pages/produtos';
import ProdutoEditor from '@/pages/produto-editor';
import Horas from '@/pages/horas';
import Agenda from '@/pages/agenda';
import Agentes from '@/pages/agentes';
import AgentesArena from '@/pages/agentes-arena';
import Trackeamento from '@/pages/trackeamento';
import Configuracoes from '@/pages/configuracoes';
import BookingProfiles, { PublicBookingPage } from '@/pages/booking-profiles';
import PublicDemoPage from '@/pages/demo-publico';
import AgendaKanban from '@/pages/agenda-kanban';
import Reunioes from '@/pages/reunioes';
import PublicMeetingPage from '@/pages/reuniao-publica';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1 } } });

function Router() {
  const [loc] = useLocation();
  if (loc.startsWith("/agendar/")) {
    const slug = decodeURIComponent(loc.slice("/agendar/".length).split(/[?#]/, 1)[0] ?? "");
    return <PublicBookingPage slug={slug} />;
  }
  if (loc.startsWith("/reuniao/")) {
    const token = loc.slice("/reuniao/".length).split(/[?#/]/, 1)[0] ?? "";
    return <PublicMeetingPage key={token} token={token} />;
  }
  if (loc.startsWith("/demo/")) {
    const token = decodeURIComponent(loc.slice("/demo/".length).split(/[?#/]/, 1)[0] ?? "");
    return <PublicDemoPage token={token} />;
  }
  if (loc === '/checkout' || loc.startsWith('/checkout/')) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="text-center">
          <h1 className="text-2xl font-semibold">Página indisponível</h1>
          <p className="font-description mt-3 text-sm text-muted-foreground">Este endereço não está mais disponível.</p>
        </div>
      </main>
    );
  }
  return (
    <AuthGate>
      <RoleScope>
        <Shell>
          <RoutedErrorBoundary>
            <AppRoutes />
          </RoutedErrorBoundary>
        </Shell>
      </RoleScope>
    </AuthGate>
  );
}

/** The voice assistant relies on admin-only provider endpoints, so it is only mounted for administrators. */
function RoleScope({ children }: { children: ReactNode }) {
  const isAdmin = useIsAdmin();
  return isAdmin ? <OctoAssistantProvider>{children}</OctoAssistantProvider> : <>{children}</>;
}

/** Renders the page only for administrators; staff see a denial without mounting the page or its queries. */
function admin(C: ComponentType) {
  return function AdminOnly() {
    return useIsAdmin() ? <C /> : <AccessDenied />;
  };
}
const AdminBooking = admin(BookingProfiles);
const AdminFinanceHome = admin(FinanceHome);
const AdminFinanceiro = admin(Financeiro);
const AdminInvoices = admin(Invoices);
const AdminContratos = admin(Contratos);
const AdminInvoiceDetail = admin(InvoiceDetail);
const AdminProdutos = admin(Produtos);
const AdminProdutoEditor = admin(ProdutoEditor);
const AdminAgentesArena = admin(AgentesArena);
const AdminAgentes = admin(Agentes);
const AdminTrackeamento = admin(Trackeamento);
const AdminConfiguracoes = admin(Configuracoes);
const AdminUsuarios = admin(Usuarios);

function AppRoutes() {
  const isAdmin = useIsAdmin();
  return (
    <Switch>
      <Route path="/multi-agenda/links" component={AdminBooking} />
      <Route path="/" component={isAdmin ? AdminFinanceHome : StaffDashboard} />
      <Route path="/dashboard" component={isAdmin ? Dashboard : StaffDashboard} />
      <Route path="/crm" component={Crm} />
      <Route path="/clientes" component={Clientes} />
      <Route path="/clientes/projetos" component={Projetos} />
      <Route path="/clientes/projetos/:id" component={ProjetoDetail} />
      <Route path="/financeiro" component={AdminFinanceiro} />
      <Route path="/invoices" component={AdminInvoices} />
      <Route path="/contratos" component={AdminContratos} />
      <Route path="/invoices/nova">{() => (isAdmin ? <InvoiceNew /> : <AccessDenied />)}</Route>
      <Route path="/invoices/:id/editar">{(params) => (isAdmin ? <InvoiceNew editMode invoiceId={params.id} /> : <AccessDenied />)}</Route>
      <Route path="/invoices/:id" component={AdminInvoiceDetail} />
      <Route path="/produtos" component={AdminProdutos} />
      <Route path="/produtos/novo" component={AdminProdutoEditor} />
      <Route path="/produtos/:id" component={AdminProdutoEditor} />
      <Route path="/horas" component={isAdmin ? Horas : StaffHoras} />
      <Route path="/multi-agenda" component={Agenda} />
      <Route path="/agenda" component={Agenda} />
      <Route path="/agenda/kanban" component={AgendaKanban} />
      <Route path="/agenda/reunioes" component={Reunioes} />
      <Route path="/agentes/arena" component={AdminAgentesArena} />
      <Route path="/agentes" component={AdminAgentes} />
      <Route path="/trackeamento" component={AdminTrackeamento} />
      <Route path="/configuracoes" component={AdminConfiguracoes} />
      <Route path="/usuarios" component={AdminUsuarios} />
      <Route path="/minha-conta" component={MinhaConta} />
      <Route component={NotFound} />
    </Switch>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
