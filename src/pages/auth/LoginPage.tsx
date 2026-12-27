import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getSafeNextPath } from "@/lib/security/redirect";
import { Button } from "@/components/ui/button";

const loginSchema = z.object({
  email: z.string().email("Enter a valid work email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const { refreshContext } = useAuth();
  const [searchParams] = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(values: LoginForm) {
    setServerError(null);
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    await refreshContext();
    const next = getSafeNextPath(searchParams.get("next"), "/dashboard");
    navigate(next, { replace: true });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-md border border-border bg-surface p-6">
        <div className="mb-5 flex items-center gap-3">
          <img src="/inaivo-logo-transparent.png" alt="Inaivo" className="h-10 w-10 object-contain" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Inaivo
            </div>
            <h1 className="text-lg font-semibold text-ink">Sign in to workspace</h1>
            <p className="text-xs text-muted">Fleet, Trade &amp; Financial Management</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-ink">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              {...register("email")}
              className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-blue-700 focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#8A2C23]">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-ink">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              {...register("password")}
              className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-blue-700 focus:outline-none"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-[#8A2C23]">{errors.password.message}</p>
            )}
          </div>

          {serverError && (
            <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-2 text-xs text-[#8A2C23]">
              {serverError}
            </div>
          )}

          <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
            {isSubmitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted">
          <Link to="/forgot-password" className="font-medium text-blue-700 hover:underline">
            Forgot password?
          </Link>
          <span>Provisioned by Superadmin</span>
        </div>
      </div>
    </main>
  );
}
