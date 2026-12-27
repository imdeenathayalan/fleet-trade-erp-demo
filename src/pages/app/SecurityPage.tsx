import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface MfaFactor {
  id: string;
  friendly_name?: string;
  factor_type: string;
  status: string;
}

export default function SecurityPage() {
  const { ctx } = useAuth();
  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadFactors = useCallback(async () => {
    setLoading(true);
    const { data, error: listErr } = await getSupabase().auth.mfa.listFactors();
    if (listErr) {
      setError(listErr.message);
    } else {
      setFactors((data?.totp ?? []) as MfaFactor[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  async function startEnroll() {
    setWorking(true);
    setError(null);
    setMessage(null);
    const { data, error: enrollErr } = await getSupabase().auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Inaivo Authenticator",
    });
    setWorking(false);
    if (enrollErr || !data) {
      setError(enrollErr?.message ?? "Failed to start TOTP enrollment");
      return;
    }
    setPendingFactorId(data.id);
    setQrSvg(data.totp.qr_code);
    setSecret(data.totp.secret);
  }

  async function verifyEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingFactorId) return;
    setWorking(true);
    setError(null);
    const supabase = getSupabase();
    const { data: chData, error: chErr } = await supabase.auth.mfa.challenge({
      factorId: pendingFactorId,
    });
    if (chErr || !chData) {
      setWorking(false);
      setError(chErr?.message ?? "Challenge failed");
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: pendingFactorId,
      challengeId: chData.id,
      code: code.trim(),
    });
    setWorking(false);
    if (verErr) {
      setError(verErr.message);
      return;
    }
    setQrSvg(null);
    setSecret(null);
    setPendingFactorId(null);
    setCode("");
    setMessage("Two-step verification is now active.");
    await loadFactors();
  }

  async function removeFactor(factorId: string) {
    setWorking(true);
    setError(null);
    const { error: unErr } = await getSupabase().auth.mfa.unenroll({ factorId });
    setWorking(false);
    if (unErr) {
      setError(unErr.message);
      return;
    }
    setMessage("Authenticator factor removed.");
    await loadFactors();
  }

  if (!ctx) return null;

  const verifiedCount = factors.filter((f) => f.status === "verified").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Security &amp; Two-Step Login</h1>
          <p className="text-xs text-muted">
            Protect Owner and Accountant accounts with an authenticator app
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex h-9 items-center rounded-md border border-border bg-white px-3 text-xs font-medium text-ink hover:bg-canvas"
        >
          Back to Settings
        </Link>
      </div>

      <Panel>
        <PanelHeader
          title="Authenticator App"
          description={`Signed in as ${ctx.email || "user"}`}
          action={
            <Badge tone={verifiedCount > 0 ? "success" : "warning"}>
              {verifiedCount > 0 ? "Enabled" : "Not Enabled"}
            </Badge>
          }
        />

        {error && (
          <div className="mb-3 rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-3 rounded-md border border-success-border bg-success-bg px-3 py-2 text-xs text-success-text">
            {message}
          </div>
        )}

        {loading ? (
          <div className="h-24 animate-pulse rounded-md bg-canvas" />
        ) : (
          <div className="space-y-4">
            {factors.length > 0 && (
              <div className="space-y-2">
                {factors.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium text-ink">{f.friendly_name || "TOTP Factor"}</p>
                      <p className="text-xs text-muted">Status: {f.status}</p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={working}
                      onClick={() => void removeFactor(f.id)}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {!qrSvg && (
              <Button onClick={() => void startEnroll()} disabled={working}>
                {working ? "Preparing..." : "Add Authenticator App"}
              </Button>
            )}

            {qrSvg && (
              <form
                onSubmit={verifyEnroll}
                className="space-y-3 rounded-md border border-border bg-canvas p-4"
              >
                <p className="text-xs font-medium text-ink">
                  Scan this QR code in Google Authenticator, Authy, or 1Password, then enter the 6-digit code.
                </p>
                <div
                  className="inline-block rounded-md border border-border bg-white p-2"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
                {secret && (
                  <p className="font-mono text-xs text-muted">Manual secret: {secret}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="123456"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    className="h-11 w-40 rounded-md border border-border bg-white px-3 font-mono text-sm text-ink"
                  />
                  <Button type="submit" disabled={working}>
                    {working ? "Verifying..." : "Verify & Activate"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
