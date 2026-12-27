import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CloseIcon } from "@/components/icons/inaivo-icons";
import { useAuth } from "@/context/auth-context";
import { fetchTripReferenceData } from "@/lib/services/erp-service";
import { NewTripForm, type TripFormRefData } from "@/components/operations/new-trip-form";
import { cn } from "@/lib/utils";

interface NewTripModalContextValue {
  openNewTripModal: () => void;
  onTripCreatedVersion: number;
  notifyTripCreated: () => void;
}

const NewTripModalContext = createContext<NewTripModalContextValue | null>(null);

export function useNewTripModal() {
  const ctx = useContext(NewTripModalContext);
  if (!ctx) {
    throw new Error("useNewTripModal must be used inside NewTripModalProvider");
  }
  return ctx;
}

export function NewTripButton({
  label = "New Trip",
  className,
}: {
  label?: string;
  className?: string;
}) {
  const { openNewTripModal } = useNewTripModal();
  return (
    <button
      type="button"
      onClick={openNewTripModal}
      className={cn(
        "inline-flex h-9 items-center rounded-md bg-blue-700 px-3 text-xs font-medium text-white hover:bg-[#0B3258]",
        className
      )}
    >
      {label}
    </button>
  );
}

export function NewTripModalProvider({ children }: { children: ReactNode }) {
  const { ctx } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refData, setRefData] = useState<TripFormRefData | null>(null);
  const [onTripCreatedVersion, setOnTripCreatedVersion] = useState(0);

  const loadRefData = useCallback(async () => {
    if (!ctx?.organizationId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchTripReferenceData(ctx.organizationId);
      setRefData(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load trip form options");
    } finally {
      setLoading(false);
    }
  }, [ctx?.organizationId]);

  const openNewTripModal = useCallback(() => {
    setOpen(true);
    if (!refData) {
      void loadRefData();
    }
  }, [refData, loadRefData]);

  const notifyTripCreated = useCallback(() => {
    setOnTripCreatedVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <NewTripModalContext.Provider
      value={{ openNewTripModal, onTripCreatedVersion, notifyTripCreated }}
    >
      {children}

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-10 md:items-center md:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-[#071730]/55"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-label="New Trip"
              className="relative z-10 w-full max-w-4xl rounded-md border border-border bg-canvas shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
                <h2 className="text-sm font-semibold text-ink">New Trip</h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close New Trip modal"
                  className="rounded p-1 text-muted hover:bg-canvas hover:text-ink"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[82vh] overflow-y-auto p-4">
                {loading && !refData ? (
                  <div className="space-y-3 p-4">
                    <div className="h-9 animate-pulse rounded bg-surface" />
                    <div className="h-32 animate-pulse rounded bg-surface" />
                  </div>
                ) : loadError ? (
                  <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] p-3 text-xs text-[#8A2C23]">
                    {loadError}
                  </div>
                ) : refData ? (
                  <NewTripForm
                    refData={refData}
                    currencyCode={ctx?.currencyCode ?? "INR"}
                    onSuccess={() => {
                      setOpen(false);
                      notifyTripCreated();
                    }}
                    onCancel={() => setOpen(false)}
                    onRefDataRefresh={() => void loadRefData()}
                  />
                ) : null}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </NewTripModalContext.Provider>
  );
}
