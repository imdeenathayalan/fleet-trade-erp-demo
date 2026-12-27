import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }
    setSubmitting(true);
    try {
      const supabase = getSupabase();
      const { error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) {
        setError(updErr.message);
        return;
      }
      navigate("/dashboard", { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-md border border-border bg-surface p-6">
        <h1 className="text-base font-semibold text-ink">Set new password</h1>
        <p className="mt-0.5 text-xs text-muted">Minimum 10 characters required.</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="password" className="block text-xs font-medium text-ink">
              New Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-border px-3 text-base"
            />
          </div>
          {error && (
            <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] p-2 text-xs text-[#8A2C23]">
              {error}
            </div>
          )}
          <Button type="submit" disabled={submitting} className="h-11 w-full">
            {submitting ? "Updating..." : "Update password"}
          </Button>
        </form>
      </div>
    </main>
  );
}
