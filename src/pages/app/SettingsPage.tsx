import { Link } from "react-router-dom";
import { useAuth } from "@/context/auth-context";
import { Panel, PanelHeader } from "@/components/ui/card";
import {
  BuildingIcon,
  ChevronRightIcon,
  OrdersIcon,
  PeopleIcon,
  ReportsIcon,
  ShieldIcon,
} from "@/components/icons/inaivo-icons";

const SETTINGS_CARDS = [
  {
    title: "Business Profile & GST",
    description: "Company legal name, GSTIN, PAN, contact details, and invoice address",
    href: "/settings/organization",
    icon: BuildingIcon,
    badge: "Entity & Tax",
  },
  {
    title: "Operational Masters & Rates",
    description: "Materials (HSN & GST %), customers, suppliers, quarries, units, and rate cards",
    href: "/settings/masters",
    icon: OrdersIcon,
    badge: "Masters",
  },
  {
    title: "Users, Roles & Driver Links",
    description: "Manage team access, role permissions, and link logins to driver profiles",
    href: "/settings/users",
    icon: PeopleIcon,
    badge: "Access",
  },
  {
    title: "Security & TOTP MFA",
    description: "Enable authenticator-based two-factor verification for Owner and Accountant accounts",
    href: "/settings/security",
    icon: ShieldIcon,
    badge: "MFA",
  },
  {
    title: "Reports & CSV Exports",
    description: "Download formula-safe CSV registers for trips, sales invoices, fuel, and salary",
    href: "/settings/reports",
    icon: ReportsIcon,
    badge: "Exports",
  },
];

export default function SettingsPage() {
  const { ctx } = useAuth();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-ink sm:text-xl md:text-2xl">Settings &amp; Reports</h1>
          <p className="text-xs text-muted sm:text-sm">
            Organization configuration, masters, rate cards, security, and business exports
          </p>
        </div>
        <Link
          to="/settings/reports"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-[#0B3258] sm:min-h-[38px] sm:text-xs"
        >
          <ReportsIcon className="h-4 w-4" />
          <span>Open Reports Center</span>
        </Link>
      </div>

      {/* Responsive Icon-Rich Navigation Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SETTINGS_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              to={card.href}
              className="group flex flex-col justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-teal-500/60 hover:bg-canvas/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-blue-700 group-hover:border-teal-500/40 group-hover:text-teal-700">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="rounded bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">
                  {card.badge}
                </span>
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink group-hover:text-blue-700">
                    {card.title}
                  </h2>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{card.description}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Organization Profile" description="Active company and user session" />
          <div className="grid grid-cols-1 gap-3 p-4 text-sm sm:grid-cols-2">
            <div className="rounded-md border border-border bg-canvas/50 p-3">
              <span className="block text-xs text-muted">Organization</span>
              <span className="mt-0.5 block font-semibold text-ink">{ctx?.organizationName}</span>
            </div>
            <div className="rounded-md border border-border bg-canvas/50 p-3">
              <span className="block text-xs text-muted">Currency</span>
              <span className="mt-0.5 block font-semibold text-ink">{ctx?.currencyCode}</span>
            </div>
            <div className="rounded-md border border-border bg-canvas/50 p-3">
              <span className="block text-xs text-muted">Your Role</span>
              <span className="mt-0.5 block font-semibold text-ink">{ctx?.roleName}</span>
            </div>
            <div className="rounded-md border border-border bg-canvas/50 p-3">
              <span className="block text-xs text-muted">Active User</span>
              <span className="mt-0.5 block truncate font-semibold text-ink">{ctx?.email}</span>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="GST &amp; Tax Setup"
            description="How GST is applied across materials and invoices"
          />
          <div className="divide-y divide-border">
            <div className="flex items-start gap-3 p-4">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-semibold text-blue-700 border border-border">
                1
              </span>
              <div className="text-xs leading-relaxed text-muted">
                <span className="font-semibold text-ink">Business GSTIN:</span> Set your company GSTIN, PAN, and billing address in{" "}
                <Link to="/settings/organization" className="font-medium text-blue-700 hover:underline">
                  Business Profile
                </Link>
                .
              </div>
            </div>
            <div className="flex items-start gap-3 p-4">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-semibold text-blue-700 border border-border">
                2
              </span>
              <div className="text-xs leading-relaxed text-muted">
                <span className="font-semibold text-ink">Material HSN &amp; GST %:</span> Configure HSN codes and tax slabs (e.g. 5% for aggregates, 18% for freight) in{" "}
                <Link to="/settings/masters" className="font-medium text-blue-700 hover:underline">
                  Masters → Materials
                </Link>
                .
              </div>
            </div>
            <div className="flex items-start gap-3 p-4">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-semibold text-blue-700 border border-border">
                3
              </span>
              <div className="text-xs leading-relaxed text-muted">
                <span className="font-semibold text-ink">Automatic Invoice Tax:</span> Sales invoices calculate subtotal, GST, and grand total automatically using each material&apos;s tax rate. Confirm CGST/SGST vs IGST and GTA rules with your CA.
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
