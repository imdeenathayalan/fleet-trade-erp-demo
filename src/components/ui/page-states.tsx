import { Button } from "@/components/ui/button";
import { ShieldIcon } from "@/components/icons/inaivo-icons";

export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-md border border-border bg-surface" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-md border border-border bg-surface" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-surface px-4 py-10 text-center">
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-muted">{description}</p>}
      {actionLabel && onAction && (
        <Button className="mt-4" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorRetry({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-3 rounded-md border border-danger-border bg-danger-bg px-4 py-3 text-xs text-danger-text sm:flex-row sm:items-center"
    >
      <span>{message}</span>
      <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function NoPermissionState({
  message = "You do not have permission to view this section.",
}: {
  message?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-border bg-surface px-4 py-10 text-center">
      <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-md border border-border bg-canvas text-muted">
        <ShieldIcon className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-ink">Access Restricted</p>
      <p className="mt-1 max-w-sm text-xs text-muted">{message}</p>
    </div>
  );
}
