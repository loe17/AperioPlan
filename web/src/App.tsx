import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from './session';
import { I18nProvider } from './i18n';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Loading } from './components/ui';
import { LoginPage, ChangePasswordPage } from './pages/Auth';
import { DeskPage } from './pages/Desk';
import { PluginPage } from './pages/Plugin';

const Onboarding = lazy(() => import('./components/Onboarding').then((m) => ({ default: m.Onboarding })));

const ProjectsPage = lazy(() => import('./pages/Projects'));
const CrmPage = lazy(() => import('./pages/Crm'));
const ToolPages = lazy(() => import('./pages/ToolPages'));
const CrmAccountPage = lazy(() => import('./pages/CrmAccount'));
const ProjectPage = lazy(() => import('./pages/Project'));
const TeamPage = lazy(() => import('./pages/Team'));
const InboxPage = lazy(() => import('./pages/Inbox'));
const NotesPage = lazy(() => import('./pages/Notes'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const CadPage = lazy(() => import('./pages/Cad'));
const PcbPage = lazy(() => import('./pages/Pcb'));
const AppStorePage = lazy(() => import('./pages/AppStore'));
const MeetingsPage = lazy(() => import('./pages/Meetings'));
const MeetPage = lazy(() => import('./pages/Meet'));
const PhonePage = lazy(() => import('./pages/Phone'));
const FormsPage = lazy(() => import('./pages/Forms'));
const BoardPage = lazy(() => import('./pages/Board'));
const View3DPage = lazy(() => import('./pages/View3DPage'));
const MindmapsPage = lazy(() => import('./pages/Mindmaps'));
const KnowledgePage = lazy(() => import('./pages/Knowledge'));
const WarehousePage = lazy(() => import('./pages/Warehouse'));
const InventoryPage = lazy(() => import('./pages/Inventory'));
const FinancePage = lazy(() => import('./pages/Finance'));
const PayrollPage = lazy(() => import('./pages/Payroll'));
const MaintenancePage = lazy(() => import('./pages/Maintenance'));
const QualityPage = lazy(() => import('./pages/Quality'));
const ManufacturingPage = lazy(() => import('./pages/Manufacturing'));
const PlmPage = lazy(() => import('./pages/Plm'));
const ServicePage = lazy(() => import('./pages/Service'));
const HelpdeskPage = lazy(() => import('./pages/Helpdesk'));
const ContractsPage = lazy(() => import('./pages/Contracts'));
const BookingPage = lazy(() => import('./pages/Booking'));
const EventsPage = lazy(() => import('./pages/Events'));
const PublicSupportPage = lazy(() => import('./pages/Helpdesk').then((m) => ({ default: m.PublicSupportPage })));
const PublicBookingPage = lazy(() => import('./pages/Booking').then((m) => ({ default: m.PublicBookingPage })));
const PublicEventPage = lazy(() => import('./pages/Events').then((m) => ({ default: m.PublicEventPage })));
const MyPayslipsPage = lazy(() => import('./pages/Payroll').then((m) => ({ default: m.MyPayslipsPage })));
const PublicKbPage = lazy(() => import('./pages/Knowledge').then((m) => ({ default: m.PublicKbPage })));
const PublicFormPage = lazy(() => import('./pages/Forms').then((m) => ({ default: m.PublicFormPage })));
const ExpensesPage = lazy(() => import('./pages/Expenses'));
const PlanningPage = lazy(() => import('./pages/Planning'));
const HrPage = lazy(() => import('./pages/Hr'));
const MyHrPage = lazy(() => import('./pages/Hr').then((m) => ({ default: m.MyHrPage })));
const PublicJobPage = lazy(() => import('./pages/Hr').then((m) => ({ default: m.PublicJobPage })));
const TrainingPage = lazy(() => import('./pages/Training'));
const FleetPage = lazy(() => import('./pages/Fleet'));
const ApprovalsPage = lazy(() => import('./pages/Approvals'));
const EsignPage = lazy(() => import('./pages/Esign'));
const PublicSignPage = lazy(() => import('./pages/Esign').then((m) => ({ default: m.PublicSignPage })));
const BiPage = lazy(() => import('./pages/Bi'));
const StudioPage = lazy(() => import('./pages/Studio'));
const SustainabilityPage = lazy(() => import('./pages/Sustainability'));
const TimePage = lazy(() => import('./pages/Time'));
const AbsencesPage = lazy(() => import('./pages/Absences'));
const CalendarPage = lazy(() => import('./pages/Calendar'));
const ChatPage = lazy(() => import('./pages/Chat'));
const MailPage = lazy(() => import('./pages/Mail'));
const KvpPage = lazy(() => import('./pages/Kvp'));
const SharePage = lazy(() => import('./pages/Share'));
const ResourcesPage = lazy(() => import('./pages/Resources'));
const OfficePage = lazy(() => import('./pages/Office'));

export function App() {
  const { me, loading, connectionError, refresh } = useSession();
  const { pathname } = useLocation();
  const lang = me?.locale ?? (navigator.language.startsWith('de') ? 'de' : 'en');

  const wrapPublic = (node: React.ReactNode, label: string) => (
    <I18nProvider lang={lang}>
      <ErrorBoundary resetKey={pathname} label={label}>
        <Suspense fallback={<Loading />}>{node}</Suspense>
      </ErrorBoundary>
    </I18nProvider>
  );

  // Öffentliche Freigabelinks funktionieren ohne Anmeldung
  // Meeting-Gäste ohne Benutzerkonto
  if (pathname.startsWith('/meet/')) return wrapPublic(<MeetPage />, 'Meeting');
  if (pathname.startsWith('/form/')) return wrapPublic(<PublicFormPage />, 'Formular');
  if (pathname.startsWith('/kb/')) return wrapPublic(<PublicKbPage />, 'Wissensdatenbank');
  if (pathname.startsWith('/support')) return wrapPublic(<PublicSupportPage />, 'Support');
  if (pathname.startsWith('/book/')) return wrapPublic(<PublicBookingPage />, 'Terminbuchung');
  if (pathname.startsWith('/event/')) return wrapPublic(<PublicEventPage />, 'Veranstaltung');
  if (pathname.startsWith('/sign/')) return wrapPublic(<PublicSignPage />, 'Signatur');
  if (pathname.startsWith('/jobs/')) return wrapPublic(<PublicJobPage />, 'Stellenangebot');
  if (pathname.startsWith('/s/')) return wrapPublic(<SharePage />, 'Freigabe');

  if (loading) return <Loading />;
  if (!me && connectionError) {
    return (
      <I18nProvider lang={lang}>
        <div className="page" style={{ maxWidth: 480, marginTop: 80 }}>
          <div className="card" style={{ padding: 20 }}>
            <h2 style={{ marginBottom: 8 }}>Server vorübergehend nicht erreichbar</h2>
            <p className="muted" style={{ marginBottom: 14 }}>{connectionError}</p>
            <button type="button" className="btn primary" onClick={() => void refresh()}>Erneut verbinden</button>
          </div>
        </div>
      </I18nProvider>
    );
  }
  if (!me) return <I18nProvider lang={lang}><ErrorBoundary resetKey={pathname} label="Anmeldung"><LoginPage /></ErrorBoundary></I18nProvider>;
  if (me.mustChangePassword) return <I18nProvider lang={lang}><ErrorBoundary resetKey={pathname} label="Passwort ändern"><ChangePasswordPage forced /></ErrorBoundary></I18nProvider>;
  if (pathname.startsWith('/office/')) return wrapPublic(<OfficePage />, 'Dokumenteneditor');
  if (pathname === '/view3d') return wrapPublic(<View3DPage />, '3D-Ansicht');

  return (
    <I18nProvider lang={lang}>
      <ErrorBoundary label="Oberfläche">
        <Layout>
          {connectionError && (
            <div className="locked-banner" style={{ margin: '8px 16px 0' }} role="alert">
              <span className="grow">Verbindung zum Server vorübergehend gestört ({connectionError}).</span>
              <button type="button" className="btn sm" onClick={() => void refresh()}>Erneut prüfen</button>
            </div>
          )}
          {!me.onboarded && me.role !== 'guest' && <Suspense fallback={null}><Onboarding /></Suspense>}
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<Loading />}>
              <Routes>
            <Route path="/" element={<DeskPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectPage />} />
            <Route path="/teams/:id" element={<TeamPage />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/cad" element={<CadPage />} />
            <Route path="/cad-bridge" element={<Navigate to="/cad" replace />} />
            <Route path="/pcb" element={<PcbPage />} />
            <Route path="/apps" element={<AppStorePage />} />
            <Route path="/meetings" element={<MeetingsPage />} />
            <Route path="/meetings/:id" element={<MeetingsPage />} />
            <Route path="/phone" element={<PhonePage />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/viewer3d" element={<Navigate to="/" replace />} />
            <Route path="/warehouse" element={<WarehousePage />} />
            <Route path="/warehouse/:kind/:id" element={<WarehousePage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/inventory/:id" element={<InventoryPage />} />
            <Route path="/finance" element={<FinancePage />} />
            <Route path="/payroll" element={<PayrollPage />} />
            <Route path="/payslips" element={<MyPayslipsPage />} />
            <Route path="/maintenance" element={<MaintenancePage />} />
            <Route path="/quality" element={<QualityPage />} />
            <Route path="/manufacturing" element={<ManufacturingPage />} />
            <Route path="/plm" element={<PlmPage />} />
            <Route path="/service" element={<ServicePage />} />
            <Route path="/helpdesk" element={<HelpdeskPage />} />
            <Route path="/contracts" element={<ContractsPage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/planning" element={<PlanningPage />} />
            <Route path="/hr" element={<HrPage />} />
            <Route path="/my-hr" element={<MyHrPage />} />
            <Route path="/training" element={<TrainingPage />} />
            <Route path="/fleet" element={<FleetPage />} />
            <Route path="/approvals" element={<ApprovalsPage />} />
            <Route path="/esign" element={<EsignPage />} />
            <Route path="/bi" element={<BiPage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/sustainability" element={<SustainabilityPage />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
            <Route path="/knowledge/:id" element={<KnowledgePage />} />
            <Route path="/mindmaps" element={<MindmapsPage />} />
            <Route path="/mindmaps/:id" element={<MindmapsPage />} />
            <Route path="/forms" element={<FormsPage />} />
            <Route path="/forms/:id" element={<FormsPage />} />
            <Route path="/forms/:id/:mode" element={<FormsPage />} />
            <Route path="/time" element={<TimePage />} />
            <Route path="/absences" element={<AbsencesPage />} />
            <Route path="/crm" element={<CrmPage />} />
            <Route path="/purchasing" element={<ToolPages tool="purchasing" />} />
            <Route path="/calculations" element={<ToolPages tool="calculation" />} />
            <Route path="/crm/:id" element={<CrmAccountPage />} />
            <Route path="/calendar" element={<CalendarPage mode="me" />} />
            <Route path="/calendar/team" element={<CalendarPage mode="team" />} />
            <Route path="/calendar/resources" element={<ResourcesPage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/mail" element={<MailPage />} />
            <Route path="/kvp" element={<KvpPage />} />
            <Route path="/settings/*" element={<SettingsPage />} />
            <Route path="/plugin/:id" element={<PluginPage />} />
            <Route path="*" element={<div className="page"><h1>Seite nicht gefunden</h1></div>} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </Layout>
      </ErrorBoundary>
    </I18nProvider>
  );
}
