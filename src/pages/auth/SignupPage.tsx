import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { getSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";

const signupSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email is required"),
  password: z.string().min(10, "Password must be at least 10 characters"),
});

type SignupForm = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
  });

  async function onSubmit(values: SignupForm) {
    setServerError(null);
    setNotice(null);
    const supabase = getSupabase();
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: { data: { full_name: values.fullName } },
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    if (data.user && data.session) {
      await supabase.from("profiles").upsert({
        id: data.user.id,
        full_name: values.fullName,
        email: values.email,
      });
      navigate("/onboarding", { replace: true });
    } else {
      setNotice("Check your email to confirm your account, then sign in to create your organization.");
    }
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
            <h1 className="text-lg font-semibold text-ink">Create account</h1>
            <p className="text-xs text-muted">Set up your business owner profile</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div>
            <label htmlFor="fullName" className="block text-xs font-medium text-ink">
              Full Name
            </label>
            <input
              id="fullName"
              type="text"
              {...register("fullName")}
              className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-blue-700 focus:outline-none"
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-[#8A2C23]">{errors.fullName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-ink">
              Work Email
            </label>
            <input
              id="email"
              type="email"
              {...register("email")}
              className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 text-base text-ink focus:border-blue-700 focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#8A2C23]">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-ink">
              Password (min 10 chars)
            </label>
            <input
              id="password"
              type="password"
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

          {notice && (
            <div className="rounded border border-[#C5DED4] bg-[#E8F2EE] px-3 py-2 text-xs text-[#1B5E4A]">
              {notice}
            </div>
          )}

          <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
            {isSubmitting ? "Creating account..." : "Continue"}
          </Button>
        </form>

        <div className="mt-4 border-t border-border pt-3 text-center text-xs text-muted">
          Already registered?{" "}
          <Link to="/login" className="font-medium text-blue-700 hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
