import { Suspense, lazy, type ComponentType } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/auth-context";
import { AppShell } from "@/components/layout/app-shell";
import { NewTripModalProvider } from "@/components/operations/new-trip-modal";

import LoginPage from "@/pages/auth/LoginPage";
import SignupPage from "@/pages/auth/SignupPage";
import ForgotPasswordPage from "@/pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/auth/ResetPasswordPage";
import OnboardingPage from "@/pages/auth/OnboardingPage";

function lazyWithRetry<T extends ComponentType<unknown>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      sessionStorage.removeItem("inaivo_chunk_reload");
      return mod;
    } catch (err) {
      if (!sessionStorage.getItem("inaivo_chunk_reload")) {
        sessionStorage.setItem("inaivo_chunk_reload", "1");
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}

const DashboardPage = lazyWithRetry(() => import("@/pages/app/DashboardPage"));
const OperationsPage = lazyWithRetry(() => import("@/pages/app/OperationsPage"));
const OrdersPage = lazyWithRetry(() => import("@/pages/app/OrdersPage"));
const FleetPage = lazyWithRetry(() => import("@/pages/app/FleetPage"));
const PeoplePage = lazyWithRetry(() => import("@/pages/app/PeoplePage"));
const AccountsPage = lazyWithRetry(() => import("@/pages/app/AccountsPage"));
const ExpensesPage = lazyWithRetry(() => import("@/pages/app/ExpensesPage"));
const PaymentsPage = lazyWithRetry(() => import("@/pages/app/PaymentsPage"));
const DriverPage = lazyWithRetry(() => import("@/pages/app/DriverPage"));
const SettingsPage = lazyWithRetry(() => import("@/pages/app/SettingsPage"));
const MastersPage = lazyWithRetry(() => import("@/pages/app/MastersPage"));
const UsersPage = lazyWithRetry(() => import("@/pages/app/UsersPage"));
const OrganizationPage = lazyWithRetry(() => import("@/pages/app/OrganizationPage"));
const SecurityPage = lazyWithRetry(() => import("@/pages/app/SecurityPage"));
const ReportsPage = lazyWithRetry(() => import("@/pages/app/ReportsPage"));
const SuperadminPage = lazyWithRetry(() => import("@/pages/app/SuperadminPage"));

function PageLoader() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-48 animate-pulse rounded-md bg-white border border-border" />
      <div className="h-44 animate-pulse rounded-md bg-white border border-border" />
    </div>
  );
}

function ProtectedShell() {
  const { user, ctx, loading, needsOnboarding } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-white px-5 py-3 shadow-sm">
          <img src="/inaivo-logo-transparent.png" alt="Inaivo" className="h-7 w-7 object-contain" />
          <span className="text-sm font-medium text-ink">Loading Inaivo ERP...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (needsOnboarding || !ctx) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <NewTripModalProvider>
      <AppShell>
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </AppShell>
    </NewTripModalProvider>
  );
}

function PlatformAdminShell() {
  const { user, loading, platformAdminStatus } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-white px-5 py-3 shadow-sm">
          <img src="/inaivo-logo-transparent.png" alt="Inaivo" className="h-7 w-7 object-contain" />
          <span className="text-sm font-medium text-ink">Loading Inaivo ERP...</span>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (platformAdminStatus === "none") return <Navigate to="/dashboard" replace />;

  return (
    <NewTripModalProvider>
      <AppShell>
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </AppShell>
    </NewTripModalProvider>
  );
}

function HomeRedirect() {
  const { user, ctx, loading, needsOnboarding, isPlatformAdmin } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (needsOnboarding || !ctx) {
    return <Navigate to={isPlatformAdmin ? "/superadmin" : "/onboarding"} replace />;
  }
  if (ctx.roleSlug === "driver") return <Navigate to="/driver" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />

        <Route element={<PlatformAdminShell />}>
          <Route path="/superadmin" element={<SuperadminPage />} />
        </Route>

        <Route element={<ProtectedShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/operations" element={<OperationsPage />} />
          <Route path="/operations/orders" element={<OrdersPage />} />
          <Route path="/fleet" element={<FleetPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/accounts/expenses" element={<ExpensesPage />} />
          <Route path="/accounts/payments" element={<PaymentsPage />} />
          <Route path="/driver" element={<DriverPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/masters" element={<MastersPage />} />
          <Route path="/settings/users" element={<UsersPage />} />
          <Route path="/settings/organization" element={<OrganizationPage />} />
          <Route path="/settings/security" element={<SecurityPage />} />
          <Route path="/settings/reports" element={<ReportsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AuthProvider>
  );
}
