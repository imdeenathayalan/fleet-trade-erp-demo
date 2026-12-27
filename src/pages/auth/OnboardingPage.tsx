import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";

export default function OnboardingPage() {
  const navigate = useNavigate();
  const { ctx, loading, needsOnboarding, isPlatformAdmin, refreshContext, signOut } = useAuth();

  useEffect(() => {
    if (!loading && ctx && !needsOnboarding) {
      navigate(ctx.roleSlug === "driver" ? "/driver" : "/dashboard", { replace: true });
    } else if (!loading && isPlatformAdmin) {
      navigate("/superadmin", { replace: true });
    }
  }, [ctx, loading, needsOnboarding, isPlatformAdmin, navigate]);

  if (loading || (ctx && !needsOnboarding)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-white px-5 py-3 shadow-sm">
          <img src="/inaivo-logo-transparent.png" alt="Inaivo" className="h-7 w-7 object-contain" />
          <span className="text-sm font-medium text-ink">Loading Inaivo ERP...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 text-center shadow-sm">
        <img
          src="/inaivo-logo-transparent.png"
          alt="Inaivo"
          className="mx-auto mb-3 h-10 w-10 object-contain"
        />
        <h1 className="text-lg font-semibold text-ink">
          {isPlatformAdmin ? "Platform Superadmin" : "Account Pending Provisioning"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {isPlatformAdmin ? (
            <>
              Self-serve organization creation is disabled. Use{" "}
              <strong className="text-ink">Platform Superadmin</strong> to create and manage
              companies and owners.
            </>
          ) : (
            <>
              Company owner accounts are provisioned by{" "}
              <strong className="text-ink">INAIVO IT Solutions</strong>. Once your administrator
              creates your company for this email, click Check Status below.
            </>
          )}
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {isPlatformAdmin ? (
            <Link to="/superadmin" className="flex-1">
              <Button type="button" className="w-full">
                Open Superadmin
              </Button>
            </Link>
          ) : (
            <Button type="button" className="flex-1" onClick={() => void refreshContext()}>
              Check Status
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={() => void signOut().then(() => navigate("/login", { replace: true }))}
          >
            Sign Out
          </Button>
        </div>
      </div>
    </main>
  );
}
