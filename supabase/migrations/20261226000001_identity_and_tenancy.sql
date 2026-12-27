-- Migration 001: Identity, Multi-Tenancy, Roles, Permissions & RLS Helpers
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Organizations (Tenant Root)
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  legal_name TEXT,
  gstin TEXT,
  pan TEXT,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  financial_year_start_month SMALLINT NOT NULL DEFAULT 4 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  require_delivery_verification_before_billing BOOLEAN NOT NULL DEFAULT TRUE,
  expense_approval_threshold NUMERIC(14,2) NOT NULL DEFAULT 5000.00,
  address TEXT,
  phone TEXT,
  email TEXT,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Branches
CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  is_head_office BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

-- User Profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  default_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Global Permissions Catalog
CREATE TABLE public.permissions (
  key TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  description TEXT NOT NULL
);

INSERT INTO public.permissions (key, module, description) VALUES
  ('dashboard.view', 'dashboard', 'View business dashboard'),
  ('operations.orders.view', 'operations', 'View customer orders'),
  ('operations.orders.manage', 'operations', 'Create and update orders'),
  ('operations.trips.view', 'operations', 'View trips'),
  ('operations.trips.create', 'operations', 'Create trips'),
  ('operations.trips.assign', 'operations', 'Assign vehicles and drivers to trips'),
  ('operations.trips.cancel', 'operations', 'Cancel trips'),
  ('operations.deliveries.submit', 'operations', 'Submit delivery proof'),
  ('operations.deliveries.verify', 'operations', 'Verify or reject completed deliveries'),
  ('operations.rates.view', 'operations', 'View purchase and selling rate cards'),
  ('operations.rates.manage', 'operations', 'Manage rate cards'),
  ('operations.rates.override', 'operations', 'Override trip rates outside rate cards'),
  ('fleet.vehicles.view', 'fleet', 'View vehicles and documents'),
  ('fleet.vehicles.manage', 'fleet', 'Manage vehicles and documents'),
  ('fleet.fuel.manage', 'fleet', 'Record fuel and odometer entries'),
  ('fleet.maintenance.manage', 'fleet', 'Manage maintenance and vehicle expenses'),
  ('people.employees.view', 'people', 'View employee directory'),
  ('people.employees.manage', 'people', 'Create and update employees'),
  ('people.attendance.view', 'people', 'View organization attendance'),
  ('people.attendance.self', 'people', 'Mark own attendance'),
  ('people.attendance.correct', 'people', 'Correct attendance records with audit log'),
  ('people.leave.manage', 'people', 'Approve or reject leave requests'),
  ('hr.salary.view', 'people', 'View restricted salary and payroll records'),
  ('hr.salary.manage', 'people', 'Manage salary structures'),
  ('hr.payroll.manage', 'people', 'Process payroll runs'),
  ('accounts.invoices.view', 'accounts', 'View sales and purchase invoices'),
  ('accounts.invoices.create', 'accounts', 'Create draft invoices'),
  ('accounts.invoices.post', 'accounts', 'Post/finalize invoices'),
  ('accounts.invoices.reverse', 'accounts', 'Create credit/debit notes and reverse invoices'),
  ('accounts.expenses.submit', 'accounts', 'Submit trip or general expenses'),
  ('accounts.expenses.view', 'accounts', 'View organization expenses'),
  ('accounts.expenses.approve', 'accounts', 'Verify and approve expenses'),
  ('accounts.payments.view', 'accounts', 'View payments, advances, and outstanding'),
  ('accounts.payments.manage', 'accounts', 'Record payments, advances, and allocations'),
  ('reports.operational.view', 'reports', 'View operational and trip reports'),
  ('reports.financial.view', 'reports', 'View financial and profitability reports'),
  ('reports.fleet.view', 'reports', 'View fleet and fuel reports'),
  ('reports.hr.view', 'reports', 'View HR attendance and salary reports'),
  ('reports.export', 'reports', 'Export authorized reports to CSV/PDF'),
  ('settings.org.manage', 'settings', 'Manage organization profile and branches'),
  ('settings.users.manage', 'settings', 'Invite users and manage roles/permissions'),
  ('settings.masters.manage', 'settings', 'Manage customers, suppliers, quarries, materials, units'),
  ('approvals.manage', 'governance', 'Approve or reject approval requests'),
  ('audit.view', 'governance', 'View audit logs')
ON CONFLICT (key) DO NOTHING;

-- Roles (per organization)
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug)
);

-- Role Permissions
CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES public.permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);

-- Organization Members
CREATE TABLE public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended')),
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

-- Member-level permission overrides
CREATE TABLE public.member_permissions (
  member_id UUID NOT NULL REFERENCES public.organization_members(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES public.permissions(key) ON DELETE CASCADE,
  effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
  PRIMARY KEY (member_id, permission_key)
);

CREATE INDEX idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX idx_org_members_org ON public.organization_members(organization_id);
CREATE INDEX idx_branches_org ON public.branches(organization_id);

-- RLS Helper Functions (SECURITY DEFINER with pinned search_path)
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_org_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_org_member(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id UUID, p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.roles r ON r.id = om.role_id
    LEFT JOIN public.role_permissions rp
      ON rp.role_id = r.id AND rp.permission_key = p_permission
    LEFT JOIN public.member_permissions mp
      ON mp.member_id = om.id AND mp.permission_key = p_permission
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.status = 'active'
      AND (
        mp.effect = 'allow'
        OR (mp.effect IS NULL AND (r.slug = 'owner' OR rp.permission_key IS NOT NULL))
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_org_permission(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_org_permission(UUID, TEXT) TO authenticated;

-- Enable RLS
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_permissions ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (id = auth.uid());

CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "Authenticated can view permissions catalog" ON public.permissions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Members can view their organizations" ON public.organizations
  FOR SELECT USING (public.is_org_member(id));

CREATE POLICY "Authorized users can update their organizations" ON public.organizations
  FOR UPDATE USING (public.has_org_permission(id, 'settings.org.manage'))
  WITH CHECK (public.has_org_permission(id, 'settings.org.manage'));

CREATE POLICY "Members can view org branches" ON public.branches
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY "Admins can manage org branches" ON public.branches
  FOR ALL USING (public.has_org_permission(organization_id, 'settings.org.manage'))
  WITH CHECK (public.has_org_permission(organization_id, 'settings.org.manage'));

CREATE POLICY "Members can view org roles" ON public.roles
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY "Admins can manage org roles" ON public.roles
  FOR ALL USING (public.has_org_permission(organization_id, 'settings.users.manage'))
  WITH CHECK (public.has_org_permission(organization_id, 'settings.users.manage'));

CREATE POLICY "Members can view role permissions" ON public.role_permissions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_id AND public.is_org_member(r.organization_id)
    )
  );

CREATE POLICY "Admins can manage role permissions" ON public.role_permissions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_id AND public.has_org_permission(r.organization_id, 'settings.users.manage')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_id AND public.has_org_permission(r.organization_id, 'settings.users.manage')
    )
  );

CREATE POLICY "Members can view org members" ON public.organization_members
  FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY "Admins can manage org members" ON public.organization_members
  FOR ALL USING (public.has_org_permission(organization_id, 'settings.users.manage'))
  WITH CHECK (public.has_org_permission(organization_id, 'settings.users.manage'));

CREATE POLICY "Admins can manage member permissions" ON public.member_permissions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.id = member_id AND public.has_org_permission(om.organization_id, 'settings.users.manage')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.id = member_id AND public.has_org_permission(om.organization_id, 'settings.users.manage')
    )
  );
