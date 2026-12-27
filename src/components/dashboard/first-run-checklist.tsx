import { Link } from "react-router-dom";
import { Panel, PanelHeader } from "@/components/ui/card";

export function FirstRunChecklist({
  counts,
}: {
  counts: {
    materials: number;
    customers: number;
    suppliers: number;
    vehicles: number;
    drivers: number;
    trips: number;
  };
}) {
  const steps = [
    { label: "Add Material", done: counts.materials > 0, href: "/settings/masters" },
    { label: "Add Customer", done: counts.customers > 0, href: "/settings/masters" },
    { label: "Add Quarry", done: counts.suppliers > 0, href: "/settings/masters" },
    { label: "Add Vehicle", done: counts.vehicles > 0, href: "/fleet" },
    { label: "Add Driver", done: counts.drivers > 0, href: "/people" },
    { label: "Create First Trip", done: counts.trips > 0, href: "/operations" },
  ];

  const allDone = steps.every((s) => s.done);
  if (allDone) return null;

  return (
    <Panel>
      <PanelHeader
        title="Workspace Setup Checklist"
        description="Complete these steps to start dispatching trips"
      />
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((s) => (
          <Link
            key={s.label}
            to={s.href}
            className={`rounded border px-3 py-2 text-xs font-medium ${
              s.done
                ? "border-[#C5DED4] bg-[#E8F2EE] text-[#1B5E4A]"
                : "border-border bg-surface text-ink hover:border-blue-700"
            }`}
          >
            <span className="mr-1.5">{s.done ? "✓" : "○"}</span>
            {s.label}
          </Link>
        ))}
      </div>
    </Panel>
  );
}
