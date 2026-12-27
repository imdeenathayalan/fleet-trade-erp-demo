import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  DashboardIcon,
  TripsIcon,
  OrdersIcon,
  FleetIcon,
  PeopleIcon,
  InvoicesIcon,
  ExpensesIcon,
  PaymentsIcon,
  ReportsIcon,
  SettingsIcon,
  ShieldIcon,
  SidebarCollapseIcon,
  SidebarExpandIcon,
  PlusIcon,
  SignOutIcon,
} from "@/components/icons/inaivo-icons";
import {
  MobileBubbleTabBar,
  MobileNavToggle,
  SidebarNavItem,
} from "@/components/motion/navigation-motions";
import {
  BreadcrumbBar,
  CommandPalette,
} from "@/components/motion/menu-motions";
import { useAuth } from "@/context/auth-context";
import { useNewTripModal } from "@/components/operations/new-trip-modal";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { cn } from "@/lib/utils";

const NAV_GROUPS = [
  {
    title: "OPERATIONS",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: <DashboardIcon className="h-4 w-4" /> },
      { href: "/operations", label: "Trips", icon: <TripsIcon className="h-4 w-4" /> },
      { href: "/operations/orders", label: "Orders", icon: <OrdersIcon className="h-4 w-4" /> },
    ],
  },
  {
    title: "FLEET & PEOPLE",
    items: [
      { href: "/fleet", label: "Fleet", icon: <FleetIcon className="h-4 w-4" /> },
      { href: "/people", label: "People", icon: <PeopleIcon className="h-4 w-4" /> },
    ],
  },
  {
    title: "ACCOUNTS",
    items: [
      { href: "/accounts", label: "Invoices", icon: <InvoicesIcon className="h-4 w-4" /> },
      { href: "/accounts/expenses", label: "Expenses", icon: <ExpensesIcon className="h-4 w-4" /> },
      { href: "/accounts/payments", label: "Payments", icon: <PaymentsIcon className="h-4 w-4" /> },
    ],
  },
  {
    title: "SETTINGS & REPORTS",
    items: [
      { href: "/settings/reports", label: "Reports", icon: <ReportsIcon className="h-4 w-4" /> },
      { href: "/settings", label: "Settings", icon: <SettingsIcon className="h-4 w-4" /> },
    ],
  },
];

const COMMANDS = [
  { label: "Business Dashboard", section: "Dashboard", href: "/dashboard" },
  { label: "Trips & Deliveries", section: "Operations", href: "/operations" },
  { label: "Orders", section: "Operations", href: "/operations/orders" },
  { label: "Vehicles & Maintenance", section: "Fleet", href: "/fleet" },
  { label: "Employees & Attendance", section: "People", href: "/people" },
  { label: "Sales & Purchase Invoices", section: "Accounts", href: "/accounts" },
  { label: "Expenses & Bills", section: "Accounts", href: "/accounts/expenses" },
  { label: "Payments & Advances", section: "Accounts", href: "/accounts/payments" },
  { label: "Reports Center", section: "Settings & Reports", href: "/settings/reports" },
  { label: "Masters & Rate Cards", section: "Settings & Reports", href: "/settings/masters" },
  { label: "Users & Driver Links", section: "Settings & Reports", href: "/settings/users" },
  { label: "Settings Overview", section: "Settings & Reports", href: "/settings" },
  { label: "Driver Mobile Portal", section: "Driver", href: "/driver" },
];

export function AppShell({
  breadcrumbs,
  children,
}: {
  breadcrumbs?: { label: string; href?: string }[];
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { ctx, platformAdminStatus, signOut } = useAuth();
  const { openNewTripModal } = useNewTripModal();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const navGroups =
    platformAdminStatus !== "none"
      ? [
          ...NAV_GROUPS,
          {
            title: "PLATFORM",
            items: [
              { href: "/superadmin", label: "Superadmin", icon: <ShieldIcon className="h-4 w-4" /> },
            ],
          },
        ]
      : NAV_GROUPS;

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  const fullName = ctx?.fullName ?? "User";
  const orgName = ctx?.organizationName ?? "Inaivo";
  const roleName = ctx?.roleName ?? "";
  const userInitial = fullName.charAt(0).toUpperCase();

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Inaivo Deep Navy Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 68 : 256 }}
        transition={{ duration: 0.16, ease: "easeInOut" }}
        className="no-print sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/10 bg-[#071730] text-white md:flex"
      >
        <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-3.5">
          {!collapsed && (
            <Link to="/dashboard" className="flex min-w-0 items-center gap-3">
              <div className="flex flex-col items-center gap-1.5 text-center">
                <img
                  src="/inaivo-logo-transparent.png"
                  alt="Inaivo"
                  className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(255,255,255,0.22)]"
                />
                <span className="text-xs font-bold leading-none tracking-[0.12em] text-white">
                  INAIVO
                </span>
                <span className="text-[9px] font-medium leading-none tracking-[0.06em] text-[#8AB4C5]">
                  IT Solutions
                </span>
              </div>
              <div className="h-7 w-px shrink-0 bg-white/15" />
              <div className="min-w-0 truncate text-xs font-medium text-[#8AB4C5]">
                {orgName}
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          >
            {collapsed ? (
              <SidebarExpandIcon className="h-4 w-4" />
            ) : (
              <SidebarCollapseIcon className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="p-2.5">
          <button
            type="button"
            onClick={openNewTripModal}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded bg-blue-700 px-3 text-xs font-semibold text-white ring-1 ring-[#5A9AB0]/40 hover:bg-[#0B3258]"
          >
            <PlusIcon className="h-4 w-4" />
            {!collapsed && <span>New Trip</span>}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-4 overflow-y-auto px-2.5 py-1">
          {navGroups.map((group) => (
            <div key={group.title}>
              {!collapsed && (
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active =
                    pathname === item.href ||
                    (item.href !== "/dashboard" &&
                      item.href !== "/accounts" &&
                      item.href !== "/settings" &&
                      item.href !== "/operations" &&
                      pathname.startsWith(`${item.href}/`));
                  const isExactSection =
                    (item.href === "/operations" && pathname === "/operations") ||
                    (item.href === "/accounts" && pathname === "/accounts") ||
                    (item.href === "/settings" && pathname === "/settings");
                  const isActive = active || isExactSection;

                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded px-3 py-2.5 text-[13px] lg:text-sm font-medium transition-colors",
                        isActive
                          ? "border border-[#5A9AB0]/45 bg-[#103A63] font-semibold text-white"
                          : "border border-transparent text-white/75 hover:bg-white/5 hover:text-white"
                      )}
                    >
                      {item.icon}
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 bg-black/20 p-3">
          {!collapsed && (
            <div className="mb-2.5 flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-white/15 bg-blue-700 text-xs font-bold text-white">
                {userInitial}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">{fullName}</div>
                <div className="truncate text-[10px] text-white/60">{roleName}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-2 rounded border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-white/80 hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-white"
          >
            <SignOutIcon className="h-3.5 w-3.5" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <OfflineBanner />
        <header className="no-print sticky top-0 z-30 border-b border-border bg-[#071730] text-white md:bg-surface md:text-ink">
          <div className="flex h-16 items-center justify-between gap-2.5 px-3 sm:px-4 md:px-7 xl:px-9">
            <div className="flex min-w-0 items-center gap-3">
              <Link to="/dashboard" className="flex shrink-0 flex-col items-center gap-1.5 text-center md:hidden">
                <img
                  src="/inaivo-logo-transparent.png"
                  alt="Inaivo"
                  className="h-5 w-5 object-contain drop-shadow-[0_1px_2px_rgba(255,255,255,0.22)]"
                />
                <span className="text-[11px] font-bold leading-none tracking-[0.12em] text-white">
                  INAIVO
                </span>
                <span className="text-[8.5px] font-medium leading-none tracking-[0.06em] text-[#8AB4C5]">
                  IT Solutions
                </span>
              </Link>
              <span className="h-6 w-px shrink-0 bg-white/15 md:hidden" />
              {breadcrumbs && breadcrumbs.length > 0 ? (
                <BreadcrumbBar items={breadcrumbs} />
              ) : (
                <span className="max-w-[100px] truncate text-xs font-medium text-white/80 sm:max-w-[240px] md:text-sm md:font-semibold md:text-ink">
                  {orgName}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <CommandPalette commands={COMMANDS} />
              <button
                type="button"
                onClick={openNewTripModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-xs font-medium text-white hover:bg-[#0B3258]"
              >
                <PlusIcon className="h-4 w-4" />
                <span>New Trip</span>
              </button>
              <MobileNavToggle
                open={mobileDrawerOpen}
                onToggle={() => setMobileDrawerOpen((v) => !v)}
                className="h-9 w-9 border-white/15 bg-white/10 text-white hover:bg-white/20 md:hidden"
              />
            </div>
          </div>
        </header>

        <AnimatePresence>
          {mobileDrawerOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="no-print border-b border-white/10 bg-[#071730] px-4 py-3 text-white md:hidden"
            >
              <nav className="space-y-3">
                {navGroups.map((group) => (
                  <div key={group.title}>
                    <div className="pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">
                      {group.title}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {group.items.map((item) => (
                        <SidebarNavItem
                          key={item.href}
                          href={item.href}
                          label={item.label}
                          icon={item.icon}
                          active={pathname === item.href}
                          onClick={() => setMobileDrawerOpen(false)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center justify-center gap-2 rounded border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white"
                >
                  <SignOutIcon className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="mx-auto w-full max-w-[1680px] flex-1 p-4 md:px-7 md:py-6 xl:px-9">{children}</main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <MobileBubbleTabBar
        activePath={pathname}
        items={[
          { href: "/dashboard", label: "Home", icon: <DashboardIcon className="h-5 w-5" /> },
          { href: "/operations", label: "Trips", icon: <TripsIcon className="h-5 w-5" /> },
          { href: "/fleet", label: "Fleet", icon: <FleetIcon className="h-5 w-5" /> },
          { href: "/accounts", label: "Accounts", icon: <InvoicesIcon className="h-5 w-5" /> },
          { href: "/settings", label: "More", icon: <SettingsIcon className="h-5 w-5" /> },
        ]}
      />
    </div>
  );
}
