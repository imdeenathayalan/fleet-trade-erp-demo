import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getSupabase } from "@/lib/supabase/browser";
import { uploadTenantDocument } from "@/lib/storage-upload";

export function DriverTripActions({
  tripId,
  organizationId,
  operationalStatus,
  orderedQty,
  onChanged,
}: {
  tripId: string;
  organizationId: string;
  operationalStatus: string;
  orderedQty: number;
  onChanged?: () => void;
}) {
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [qty, setQty] = useState(String(orderedQty));
  const [slip, setSlip] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStartTrip() {
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const { error: rpcErr } = await supabase.rpc("driver_start_trip", { p_trip_id: tripId });
    setBusy(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    onChanged?.();
  }

  async function handleSubmitDelivery(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      setBusy(false);
      return;
    }
    const { data: deliveryRow, error: insErr } = await supabase
      .from("deliveries")
      .insert({
        organization_id: organizationId,
        trip_id: tripId,
        delivered_quantity: Number(qty),
        weighbridge_slip_no: slip || null,
        submitted_by: session.user.id,
        verification_status: "submitted",
      })
      .select("id")
      .single();

    if (insErr) {
      setBusy(false);
      setError(insErr.message);
      return;
    }

    if (proofFile && deliveryRow) {
      const uploaded = await uploadTenantDocument({
        bucket: "delivery-documents",
        organizationId,
        folder: tripId,
        file: proofFile,
      });
      if (uploaded.error) {
        setBusy(false);
        setError(`Delivery saved, but proof upload failed: ${uploaded.error}`);
        onChanged?.();
        return;
      }
      await supabase.from("delivery_documents" as never).insert({
        organization_id: organizationId,
        delivery_id: deliveryRow.id,
        document_type: "weighbridge_slip",
        storage_path: uploaded.path,
        uploaded_by: session.user.id,
      } as never);
    }

    setBusy(false);
    setProofFile(null);
    setDeliverOpen(false);
    onChanged?.();
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {operationalStatus === "assigned" && (
          <Button size="sm" disabled={busy} onClick={handleStartTrip}>
            {busy ? "Starting..." : "Start Trip"}
          </Button>
        )}
        {(operationalStatus === "assigned" || operationalStatus === "in_progress") && (
          <Button size="sm" variant="secondary" onClick={() => setDeliverOpen((v) => !v)}>
            Submit Delivery
          </Button>
        )}
      </div>
      {error && <p className="text-[11px] text-[#8A2C23]">{error}</p>}
      {deliverOpen && (
        <form onSubmit={handleSubmitDelivery} className="flex flex-wrap items-end gap-2 pt-1">
          <div>
            <label htmlFor={`drv-qty-${tripId}`} className="mb-1 block text-[11px] font-medium text-ink">
              Delivered Qty *
            </label>
            <input
              id={`drv-qty-${tripId}`}
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="0.00"
              className="h-10 w-28 rounded border border-border px-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor={`drv-slip-${tripId}`} className="mb-1 block text-[11px] font-medium text-ink">
              Weighbridge Slip #
            </label>
            <input
              id={`drv-slip-${tripId}`}
              type="text"
              value={slip}
              onChange={(e) => setSlip(e.target.value)}
              placeholder="Slip number"
              className="h-10 w-36 rounded border border-border px-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor={`drv-proof-${tripId}`} className="mb-1 block text-[11px] font-medium text-ink">
              Delivery Proof (Photo/PDF)
            </label>
            <input
              id={`drv-proof-${tripId}`}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              className="h-10 w-44 rounded border border-border bg-white px-2 py-1.5 text-xs"
            />
          </div>
          <Button type="submit" size="sm" className="h-10" disabled={busy}>
            Confirm
          </Button>
        </form>
      )}
    </div>
  );
}
