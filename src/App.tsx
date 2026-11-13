import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "@/components/AppLayout";
import { RequireAuth } from "@/components/RequireAuth";
import DashboardPage from "@/pages/DashboardPage";
import DealsPage from "@/pages/DealsPage";
import Proposals from "@/pages/Proposals";
import Customers from "@/pages/Customers";
import CustomerProfile from "@/pages/CustomerProfile";
import DeliveryPage from "@/pages/DeliveryPage";
import UsersPage from "@/pages/UsersPage";
import TeamsPage from "@/pages/TeamsPage";
import RegionsPage from "@/pages/RegionsPage";
import EmailLogPage from "@/pages/EmailLogPage";
import MastersPage from "@/pages/MastersPage";
import Inventory from "@/pages/Inventory";
import Payments from "@/pages/Payments";
import Automation from "@/pages/Automation";
import DataControlCenterPage from "@/pages/DataControlCenterPage";
import AnalyticsApiPage from "@/pages/AnalyticsApiPage";
import ExecutivePerformancePage from "@/pages/ExecutivePerformancePage";
import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import NotFound from "./pages/NotFound.tsx";
import { useAppStore } from "@/store/useAppStore";
import { apiUrl } from "@/lib/api";
import { LIVE_ENTITY_POLL_MS } from "@/lib/queryKeys";

function DataBootstrapper() {
  const setRegions = useAppStore((s) => s.setRegions);
  const setTeams = useAppStore((s) => s.setTeams);
  const setGroups = useAppStore((s) => s.setGroups);
  const setUsers = useAppStore((s) => s.setUsers);
  const setNotifications = useAppStore((s) => s.setNotifications);
  const meId = useAppStore((s) => s.me.id);
  const meRole = useAppStore((s) => s.me.role);

  useEffect(() => {
    let mounted = true;
    const sync = async () => {
      try {
        const notifQs = new URLSearchParams({
          userId: meId || "",
          role: meRole || "",
        });
        const [regionsRes, teamsRes, groupsRes, usersRes, notificationsRes] = await Promise.all([
          fetch(apiUrl("/api/regions")),
          fetch(apiUrl("/api/teams")),
          fetch(apiUrl("/api/groups")),
          fetch(apiUrl("/api/users")),
          fetch(apiUrl(`/api/notifications?${notifQs}`)),
        ]);
        if (!mounted) return;
        if (regionsRes.ok) setRegions(await regionsRes.json());
        if (teamsRes.ok) setTeams(await teamsRes.json());
        if (groupsRes.ok) setGroups(await groupsRes.json());
        if (usersRes.ok) setUsers(await usersRes.json());
        if (notificationsRes.ok) setNotifications(await notificationsRes.json());
      } catch {
        // Keep local seeded data if backend isn't reachable.
      }
    };
    void sync();
    const intervalId = window.setInterval(() => {
      void sync();
    }, LIVE_ENTITY_POLL_MS);
    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, [setRegions, setTeams, setGroups, setUsers, setNotifications, meId, meRole]);

  return null;
}

function AutomationBootstrapper() {
  const authUserId = useAppStore((s) => s.authUserId);
  const setAutomationTemplates = useAppStore((s) => s.setAutomationTemplates);
  const setAutomationLogs = useAppStore((s) => s.setAutomationLogs);
  const setAutomationSettings = useAppStore((s) => s.setAutomationSettings);
  const automationSettings = useAppStore((s) => s.automationSettings);
  const seedTemplates = useAppStore((s) => s.automationTemplates);

  useEffect(() => {
    if (!authUserId) return;
    let mounted = true;
    const sync = async () => {
      try {
        const [tplRes, logRes, settingsRes] = await Promise.all([
          fetch(apiUrl("/api/automation/templates")),
          fetch(apiUrl("/api/automation/logs")),
          fetch(apiUrl("/api/automation/settings")),
        ]);
        if (!mounted) return;
        if (tplRes.ok) {
          const serverTemplates = (await tplRes.json()) as import("@/types").AutomationTemplate[];
          const byId = new Map(serverTemplates.map((t) => [t.id, t]));
          const missingSeed = seedTemplates.filter((t) => !byId.has(t.id));
          if (missingSeed.length > 0) {
            await Promise.all(
              missingSeed.map((t) =>
                fetch(apiUrl("/api/automation/templates"), {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(t),
                }).catch(() => undefined),
              ),
            );
            for (const t of missingSeed) byId.set(t.id, t);
          }
          setAutomationTemplates(
            Array.from(byId.values()).sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
          );
        }
        if (logRes.ok) setAutomationLogs(await logRes.json());
        if (settingsRes.ok) {
          const serverSettings = (await settingsRes.json()) as Partial<typeof automationSettings>;
          if (serverSettings && Object.keys(serverSettings).length > 0) {
            setAutomationSettings({ ...automationSettings, ...serverSettings });
          }
        }
      } catch {
        // ignore offline API
      }
    };
    void sync();
    return () => {
      mounted = false;
    };
    // Intentionally omit seedTemplates from deps — only use initial seed snapshot for missing-id merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authUserId,
    setAutomationLogs,
    setAutomationSettings,
    setAutomationTemplates,
  ]);

  return null;
}

const App = () => (
  <>
    <DataBootstrapper />
    <AutomationBootstrapper />
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-right" richColors />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/deals" element={<DealsPage />} />
            <Route path="/delivery" element={<DeliveryPage />} />
            <Route path="/proposals" element={<Proposals />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/customers/:id" element={<CustomerProfile />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/regions" element={<RegionsPage />} />
            <Route path="/email-log" element={<EmailLogPage />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/masters" element={<MastersPage />} />
            <Route path="/automation" element={<Automation />} />
            <Route path="/admin/data-control" element={<DataControlCenterPage />} />
            <Route path="/admin/executive-performance" element={<ExecutivePerformancePage />} />
            <Route path="/admin/analytics-api" element={<AnalyticsApiPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </>
);

export default App;
