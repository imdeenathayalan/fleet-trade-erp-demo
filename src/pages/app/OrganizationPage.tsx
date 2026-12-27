import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { Panel, PanelHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function OrganizationPage() {
  const { ctx, can, refreshContext } = useAuth();
  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    setLoading(true);
    setError(null);
    const { data, error: fetchErr } = await getSupabase()
      .from("organizations")
      .select("name, legal_name, gstin, pan, phone, email, address")
      .eq("id", ctx.organizationId)
      .single();

    if (fetchErr) {
      setError(fetchErr.message);
    } else if (data) {
      setName(data.name ?? "");
      setLegalName(data.legal_name ?? "");
      setGstin(data.gstin ?? "");
      setPan(data.pan ?? "");
      setPhone(data.phone ?? "");
      setEmail(data.email ?? "");
      setAddress(data.address ?? "");
    }
    setLoading(false);
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx || !can("settings.manage")) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const { error: updErr } = await getSupabase()
      .from("organizations")
      .update({
        name: name.trim(),
        legal_name: legalName.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        pan: pan.trim().toUpperCase() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ctx.organizationId);

    setSaving(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setSuccess("Business profile updated.");
    await refreshContext();
  }

  if (!ctx) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-ink">Business Profile &amp; GST</h1>
          <p className="text-xs text-muted">
            Legal entity details used on tax invoices, statements, and receipts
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
        <PanelHeader title="Organization Details" description={`Currency: ${ctx.currencyCode}`} />
        {loading ? (
          <div className="h-44 animate-pulse rounded-md bg-canvas" />
        ) : (
          <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Display Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Legal Name</label>
              <input
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">GSTIN</label>
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="29ABCDE1234F1Z5"
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm uppercase text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">PAN</label>
              <input
                value={pan}
                onChange={(e) => setPan(e.target.value)}
                placeholder="ABCDE1234F"
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm uppercase text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Phone</label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!can("settings.manage")}
                className="h-11 w-full rounded-md border border-border bg-white px-3 text-sm text-ink"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink">Registered Address</label>
              <textarea
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                disabled={!can("settings.manage")}
                className="w-full rounded-md border border-border bg-white p-3 text-sm text-ink"
              />
            </div>

            {error && (
              <p className="sm:col-span-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text">
                {error}
              </p>
            )}
            {success && (
              <p className="sm:col-span-2 rounded-md border border-success-border bg-success-bg px-3 py-2 text-xs text-success-text">
                {success}
              </p>
            )}

            {can("settings.manage") && (
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save Profile"}
                </Button>
              </div>
            )}
          </form>
        )}
      </Panel>
    </div>
  );
}
