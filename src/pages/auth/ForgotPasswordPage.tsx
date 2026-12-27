import { useState } from "react";
import { Link } from "react-router-dom";
import { getSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const supabase = getSupabase();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetErr) setError(resetErr.message);
      else setSent(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-md border border-border bg-surface p-6">
        <div className="mb-4 flex items-center gap-3">
          <img src="/inaivo-logo-transparent.png" alt="Inaivo" className="h-9 w-9 object-contain" />
          <div>
            <h1 className="text-base font-semibold text-ink">Reset password</h1>
            <p className="text-xs text-muted">We will send a secure recovery link</p>
          </div>
        </div>

        {sent ? (
          <div className="rounded border border-[#C5DED4] bg-[#E8F2EE] p-3 text-xs text-[#1B5E4A]">
            If an account exists for {email}, a recovery link has been sent.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-ink">
                Work Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-border px-3 text-base"
              />
            </div>
            {error && (
              <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] p-2 text-xs text-[#8A2C23]">
                {error}
              </div>
            )}
            <Button type="submit" disabled={submitting} className="h-11 w-full">
              {submitting ? "Sending..." : "Send reset link"}
            </Button>
          </form>
        )}

        <div className="mt-4 border-t border-border pt-3 text-center text-xs">
          <Link to="/login" className="font-medium text-blue-700 hover:underline">
            Back to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
