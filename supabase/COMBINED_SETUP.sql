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
-- Migration 002: Masters, Rate Cards, Orders, Trips, Fleet, and People
CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  gstin TEXT,
  phone TEXT,
  email TEXT,
  billing_address TEXT,
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  gstin TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.quarries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  location TEXT,
  permit_number TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organization_id, code)
);

CREATE TABLE public.materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hsn_code TEXT,
  default_unit_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
  default_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separate Purchase and Selling Rate Cards
CREATE TABLE public.rate_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  rate_type TEXT NOT NULL CHECK (rate_type IN ('purchase', 'selling')),
  name TEXT NOT NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.rate_card_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE CASCADE,
  unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  rate NUMERIC(14,4) NOT NULL CHECK (rate >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rate_card_id, material_id, unit_id)
);

-- Fleet
CREATE TABLE public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  registration_number TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  capacity_tons NUMERIC(10,2),
  current_odometer NUMERIC(12,2) NOT NULL DEFAULT 0,
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'on_trip', 'maintenance', 'inactive')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, registration_number)
);

CREATE TABLE public.vehicle_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('registration', 'insurance', 'permit', 'fitness', 'pollution', 'other')),
  document_number TEXT,
  issued_date DATE,
  expiry_date DATE NOT NULL,
  storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- People / HR
CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  is_driver BOOLEAN NOT NULL DEFAULT FALSE,
  license_number TEXT,
  license_expiry DATE,
  phone TEXT,
  email TEXT,
  join_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'terminated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, employee_code)
);

CREATE TABLE public.employee_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  document_number TEXT,
  expiry_date DATE,
  storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave', 'holiday')),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, attendance_date)
);

-- Immutable attendance correction history
CREATE TABLE public.attendance_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  attendance_record_id UUID NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  changed_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL,
  basic_salary NUMERIC(14,2) NOT NULL CHECK (basic_salary >= 0),
  allowances NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  deductions NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  net_monthly_salary NUMERIC(14,2) GENERATED ALWAYS AS (basic_salary + allowances - deductions) STORED,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.payroll_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  pay_period_month SMALLINT NOT NULL CHECK (pay_period_month BETWEEN 1 AND 12),
  pay_period_year SMALLINT NOT NULL,
  days_worked NUMERIC(5,2) NOT NULL DEFAULT 0,
  gross_amount NUMERIC(14,2) NOT NULL,
  deductions_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(14,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, pay_period_month, pay_period_year)
);

-- Orders & Trips
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  order_number TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery_date DATE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, order_number)
);

CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  ordered_quantity NUMERIC(14,3) NOT NULL CHECK (ordered_quantity > 0),
  selling_rate NUMERIC(14,4) NOT NULL CHECK (selling_rate >= 0)
);

CREATE TABLE public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  trip_number TEXT NOT NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  quarry_id UUID REFERENCES public.quarries(id) ON DELETE SET NULL,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  -- Immutable historical rate snapshots captured at trip creation
  purchase_rate_snapshot NUMERIC(14,4) NOT NULL CHECK (purchase_rate_snapshot >= 0),
  selling_rate_snapshot NUMERIC(14,4) NOT NULL CHECK (selling_rate_snapshot >= 0),
  purchase_rate_card_id UUID REFERENCES public.rate_cards(id) ON DELETE SET NULL,
  selling_rate_card_id UUID REFERENCES public.rate_cards(id) ON DELETE SET NULL,
  rate_overridden BOOLEAN NOT NULL DEFAULT FALSE,
  purchase_amount_est NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * purchase_rate_snapshot, 2)) STORED,
  sales_amount_est NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * selling_rate_snapshot, 2)) STORED,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  driver_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  trip_date DATE NOT NULL DEFAULT CURRENT_DATE,
  origin_location TEXT,
  destination_location TEXT,
  -- 5 Independent Status Dimensions
  operational_status TEXT NOT NULL DEFAULT 'draft' CHECK (operational_status IN ('draft', 'assigned', 'in_progress', 'delivered', 'cancelled')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'submitted', 'verified', 'rejected')),
  billing_status TEXT NOT NULL DEFAULT 'not_billed' CHECK (billing_status IN ('not_billed', 'partially_billed', 'fully_billed')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid', 'overdue')),
  approval_status TEXT NOT NULL DEFAULT 'not_required' CHECK (approval_status IN ('not_required', 'pending', 'approved', 'rejected')),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, trip_number)
);

CREATE TABLE public.trip_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  purchase_rate NUMERIC(14,4) NOT NULL,
  selling_rate NUMERIC(14,4) NOT NULL
);

CREATE TABLE public.trip_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  driver_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  assigned_by UUID NOT NULL REFERENCES auth.users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT
);

CREATE TABLE public.deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL UNIQUE REFERENCES public.trips(id) ON DELETE CASCADE,
  delivered_quantity NUMERIC(14,3) NOT NULL CHECK (delivered_quantity >= 0),
  weighbridge_slip_no TEXT,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_by UUID NOT NULL REFERENCES auth.users(id),
  verification_status TEXT NOT NULL DEFAULT 'submitted' CHECK (verification_status IN ('submitted', 'verified', 'rejected')),
  verified_by UUID REFERENCES auth.users(id),
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  notes TEXT
);

CREATE TABLE public.delivery_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  delivery_id UUID NOT NULL REFERENCES public.deliveries(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fleet Logs
CREATE TABLE public.fuel_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  fuel_date DATE NOT NULL DEFAULT CURRENT_DATE,
  liters NUMERIC(10,2) NOT NULL CHECK (liters > 0),
  rate_per_liter NUMERIC(10,2) NOT NULL CHECK (rate_per_liter >= 0),
  total_amount NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(liters * rate_per_liter, 2)) STORED,
  odometer_reading NUMERIC(12,2),
  station_name TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.odometer_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  reading_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reading_km NUMERIC(12,2) NOT NULL CHECK (reading_km >= 0),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  service_type TEXT NOT NULL,
  description TEXT,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  next_due_date DATE,
  next_due_km NUMERIC(12,2),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('scheduled', 'in_progress', 'completed')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.vehicle_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  description TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX idx_trips_org_date ON public.trips(organization_id, trip_date DESC);
CREATE INDEX idx_trips_customer ON public.trips(customer_id);
CREATE INDEX idx_trips_vehicle ON public.trips(vehicle_id);
CREATE INDEX idx_trips_driver ON public.trips(driver_id);
CREATE INDEX idx_trips_statuses ON public.trips(organization_id, operational_status, delivery_status, billing_status);
CREATE INDEX idx_vehicle_docs_expiry ON public.vehicle_documents(organization_id, expiry_date);
CREATE INDEX idx_attendance_org_date ON public.attendance_records(organization_id, attendance_date);

-- Enable RLS on all operational, fleet, and people tables
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quarries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.odometer_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_expenses ENABLE ROW LEVEL SECURITY;

-- Standard Tenant Policies
CREATE POLICY "Org members select customers" ON public.customers FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Masters manage customers" ON public.customers FOR ALL USING (public.has_org_permission(organization_id, 'settings.masters.manage')) WITH CHECK (public.has_org_permission(organization_id, 'settings.masters.manage'));

CREATE POLICY "Org members select suppliers" ON public.suppliers FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Masters manage suppliers" ON public.suppliers FOR ALL USING (public.has_org_permission(organization_id, 'settings.masters.manage')) WITH CHECK (public.has_org_permission(organization_id, 'settings.masters.manage'));

CREATE POLICY "Org members select quarries" ON public.quarries FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Masters manage quarries" ON public.quarries FOR ALL USING (public.has_org_permission(organization_id, 'settings.masters.manage')) WITH CHECK (public.has_org_permission(organization_id, 'settings.masters.manage'));

CREATE POLICY "Org members select units" ON public.units FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Masters manage units" ON public.units FOR ALL USING (public.has_org_permission(organization_id, 'settings.masters.manage')) WITH CHECK (public.has_org_permission(organization_id, 'settings.masters.manage'));

CREATE POLICY "Org members select materials" ON public.materials FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Masters manage materials" ON public.materials FOR ALL USING (public.has_org_permission(organization_id, 'settings.masters.manage')) WITH CHECK (public.has_org_permission(organization_id, 'settings.masters.manage'));

CREATE POLICY "Rates view rate_cards" ON public.rate_cards FOR SELECT USING (public.has_org_permission(organization_id, 'operations.rates.view') OR public.has_org_permission(organization_id, 'operations.trips.create'));
CREATE POLICY "Rates manage rate_cards" ON public.rate_cards FOR ALL USING (public.has_org_permission(organization_id, 'operations.rates.manage')) WITH CHECK (public.has_org_permission(organization_id, 'operations.rates.manage'));

CREATE POLICY "Rates view rate_card_items" ON public.rate_card_items FOR SELECT USING (public.has_org_permission(organization_id, 'operations.rates.view') OR public.has_org_permission(organization_id, 'operations.trips.create'));
CREATE POLICY "Rates manage rate_card_items" ON public.rate_card_items FOR ALL USING (public.has_org_permission(organization_id, 'operations.rates.manage')) WITH CHECK (public.has_org_permission(organization_id, 'operations.rates.manage'));

-- Vehicles & Fleet
CREATE POLICY "Org members select vehicles" ON public.vehicles FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "Fleet manage vehicles" ON public.vehicles FOR ALL USING (public.has_org_permission(organization_id, 'fleet.vehicles.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.vehicles.manage'));

CREATE POLICY "Fleet view vehicle_documents" ON public.vehicle_documents FOR SELECT USING (public.has_org_permission(organization_id, 'fleet.vehicles.view'));
CREATE POLICY "Fleet manage vehicle_documents" ON public.vehicle_documents FOR ALL USING (public.has_org_permission(organization_id, 'fleet.vehicles.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.vehicles.manage'));

CREATE POLICY "Fleet view fuel" ON public.fuel_entries FOR SELECT USING (public.has_org_permission(organization_id, 'fleet.vehicles.view') OR public.has_org_permission(organization_id, 'fleet.fuel.manage'));
CREATE POLICY "Fleet manage fuel" ON public.fuel_entries FOR ALL USING (public.has_org_permission(organization_id, 'fleet.fuel.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.fuel.manage'));

CREATE POLICY "Fleet view odometer" ON public.odometer_entries FOR SELECT USING (public.has_org_permission(organization_id, 'fleet.vehicles.view') OR public.has_org_permission(organization_id, 'fleet.fuel.manage'));
CREATE POLICY "Fleet manage odometer" ON public.odometer_entries FOR ALL USING (public.has_org_permission(organization_id, 'fleet.fuel.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.fuel.manage'));

CREATE POLICY "Fleet view maintenance" ON public.maintenance_records FOR SELECT USING (public.has_org_permission(organization_id, 'fleet.vehicles.view'));
CREATE POLICY "Fleet manage maintenance" ON public.maintenance_records FOR ALL USING (public.has_org_permission(organization_id, 'fleet.maintenance.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.maintenance.manage'));

CREATE POLICY "Fleet view vehicle_expenses" ON public.vehicle_expenses FOR SELECT USING (public.has_org_permission(organization_id, 'fleet.vehicles.view'));
CREATE POLICY "Fleet manage vehicle_expenses" ON public.vehicle_expenses FOR ALL USING (public.has_org_permission(organization_id, 'fleet.maintenance.manage')) WITH CHECK (public.has_org_permission(organization_id, 'fleet.maintenance.manage'));

-- People & Sensitive HR Isolation
CREATE POLICY "People view employees" ON public.employees FOR SELECT USING (
  public.has_org_permission(organization_id, 'people.employees.view')
  OR public.has_org_permission(organization_id, 'operations.trips.assign')
  OR user_id = auth.uid()
);
CREATE POLICY "People manage employees" ON public.employees FOR ALL USING (public.has_org_permission(organization_id, 'people.employees.manage')) WITH CHECK (public.has_org_permission(organization_id, 'people.employees.manage'));

CREATE POLICY "People view employee_documents" ON public.employee_documents FOR SELECT USING (
  public.has_org_permission(organization_id, 'people.employees.view')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "People manage employee_documents" ON public.employee_documents FOR ALL USING (public.has_org_permission(organization_id, 'people.employees.manage')) WITH CHECK (public.has_org_permission(organization_id, 'people.employees.manage'));

CREATE POLICY "Attendance view" ON public.attendance_records FOR SELECT USING (
  public.has_org_permission(organization_id, 'people.attendance.view')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "Attendance self insert" ON public.attendance_records FOR INSERT WITH CHECK (
  public.has_org_permission(organization_id, 'people.attendance.correct')
  OR (public.has_org_permission(organization_id, 'people.attendance.self') AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid()))
);
CREATE POLICY "Attendance correct update" ON public.attendance_records FOR UPDATE USING (public.has_org_permission(organization_id, 'people.attendance.correct')) WITH CHECK (public.has_org_permission(organization_id, 'people.attendance.correct'));

CREATE POLICY "Attendance events view" ON public.attendance_events FOR SELECT USING (public.has_org_permission(organization_id, 'people.attendance.view'));
CREATE POLICY "Attendance events insert" ON public.attendance_events FOR INSERT WITH CHECK (public.has_org_permission(organization_id, 'people.attendance.correct'));

CREATE POLICY "Leave view" ON public.leave_requests FOR SELECT USING (
  public.has_org_permission(organization_id, 'people.leave.manage')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "Leave insert self" ON public.leave_requests FOR INSERT WITH CHECK (
  public.has_org_permission(organization_id, 'people.leave.manage')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "Leave manage" ON public.leave_requests FOR UPDATE USING (public.has_org_permission(organization_id, 'people.leave.manage')) WITH CHECK (public.has_org_permission(organization_id, 'people.leave.manage'));

-- Strictly Restricted Salary & Payroll Policies (Accountants without hr.salary.view are blocked)
CREATE POLICY "Salary view restricted" ON public.salary_records FOR SELECT USING (
  public.has_org_permission(organization_id, 'hr.salary.view')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "Salary manage restricted" ON public.salary_records FOR ALL USING (public.has_org_permission(organization_id, 'hr.salary.manage')) WITH CHECK (public.has_org_permission(organization_id, 'hr.salary.manage'));

CREATE POLICY "Payroll view restricted" ON public.payroll_records FOR SELECT USING (
  public.has_org_permission(organization_id, 'hr.salary.view')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
);
CREATE POLICY "Payroll manage restricted" ON public.payroll_records FOR ALL USING (public.has_org_permission(organization_id, 'hr.payroll.manage')) WITH CHECK (public.has_org_permission(organization_id, 'hr.payroll.manage'));

-- Orders, Trips & Deliveries
CREATE POLICY "Orders view" ON public.orders FOR SELECT USING (public.has_org_permission(organization_id, 'operations.orders.view'));
CREATE POLICY "Orders manage" ON public.orders FOR ALL USING (public.has_org_permission(organization_id, 'operations.orders.manage')) WITH CHECK (public.has_org_permission(organization_id, 'operations.orders.manage'));

CREATE POLICY "Order items view" ON public.order_items FOR SELECT USING (public.has_org_permission(organization_id, 'operations.orders.view'));
CREATE POLICY "Order items manage" ON public.order_items FOR ALL USING (public.has_org_permission(organization_id, 'operations.orders.manage')) WITH CHECK (public.has_org_permission(organization_id, 'operations.orders.manage'));

CREATE POLICY "Trips view" ON public.trips FOR SELECT USING (
  public.has_org_permission(organization_id, 'operations.trips.view')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = driver_id AND e.user_id = auth.uid())
);
CREATE POLICY "Trips create" ON public.trips FOR INSERT WITH CHECK (public.has_org_permission(organization_id, 'operations.trips.create'));
CREATE POLICY "Trips update" ON public.trips FOR UPDATE USING (
  public.has_org_permission(organization_id, 'operations.trips.assign')
  OR public.has_org_permission(organization_id, 'operations.deliveries.verify')
  OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = driver_id AND e.user_id = auth.uid())
) WITH CHECK (public.is_org_member(organization_id));

CREATE POLICY "Trip items view" ON public.trip_items FOR SELECT USING (public.has_org_permission(organization_id, 'operations.trips.view'));
CREATE POLICY "Trip items manage" ON public.trip_items FOR ALL USING (public.has_org_permission(organization_id, 'operations.trips.create')) WITH CHECK (public.has_org_permission(organization_id, 'operations.trips.create'));

CREATE POLICY "Trip assignments view" ON public.trip_assignments FOR SELECT USING (public.has_org_permission(organization_id, 'operations.trips.view'));
CREATE POLICY "Trip assignments insert" ON public.trip_assignments FOR INSERT WITH CHECK (public.has_org_permission(organization_id, 'operations.trips.assign'));

CREATE POLICY "Deliveries view" ON public.deliveries FOR SELECT USING (
  public.has_org_permission(organization_id, 'operations.trips.view')
  OR EXISTS (SELECT 1 FROM public.trips t JOIN public.employees e ON e.id = t.driver_id WHERE t.id = trip_id AND e.user_id = auth.uid())
);
CREATE POLICY "Deliveries submit" ON public.deliveries FOR INSERT WITH CHECK (
  public.has_org_permission(organization_id, 'operations.deliveries.submit')
  OR public.has_org_permission(organization_id, 'operations.deliveries.verify')
);
CREATE POLICY "Deliveries verify" ON public.deliveries FOR UPDATE USING (public.has_org_permission(organization_id, 'operations.deliveries.verify')) WITH CHECK (public.has_org_permission(organization_id, 'operations.deliveries.verify'));

CREATE POLICY "Delivery docs view" ON public.delivery_documents FOR SELECT USING (
  public.has_org_permission(organization_id, 'operations.trips.view')
  OR uploaded_by = auth.uid()
);
CREATE POLICY "Delivery docs insert" ON public.delivery_documents FOR INSERT WITH CHECK (public.is_org_member(organization_id));
-- Migration 003: Document-Centric Accounts, Settlements, Governance & Immutability
CREATE TABLE public.document_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  prefix TEXT NOT NULL,
  current_value BIGINT NOT NULL DEFAULT 0,
  padding INTEGER NOT NULL DEFAULT 4,
  UNIQUE (organization_id, document_type, financial_year)
);

CREATE TABLE public.sales_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  balance_amount NUMERIC(14,2) GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  document_status TEXT NOT NULL DEFAULT 'draft' CHECK (document_status IN ('draft', 'posted', 'reversed', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid', 'overdue')),
  posted_snapshot JSONB,
  posted_at TIMESTAMPTZ,
  posted_by UUID REFERENCES auth.users(id),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, financial_year, invoice_number)
);

CREATE TABLE public.sales_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sales_invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  material_id UUID REFERENCES public.materials(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  hsn_code TEXT,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  rate NUMERIC(14,4) NOT NULL CHECK (rate >= 0),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  line_subtotal NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * rate, 2)) STORED,
  line_tax NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(ROUND(quantity * rate, 2) * tax_rate / 100.0, 2)) STORED,
  line_total NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * rate, 2) + ROUND(ROUND(quantity * rate, 2) * tax_rate / 100.0, 2)) STORED
);

-- Many-to-many link supporting multiple trips in one invoice & split/partial invoicing
CREATE TABLE public.invoice_trip_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sales_invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE RESTRICT,
  billed_quantity NUMERIC(14,3) NOT NULL CHECK (billed_quantity > 0),
  billed_amount NUMERIC(14,2) NOT NULL CHECK (billed_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.purchase_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  supplier_invoice_ref TEXT,
  financial_year TEXT NOT NULL,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  balance_amount NUMERIC(14,2) GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  document_status TEXT NOT NULL DEFAULT 'draft' CHECK (document_status IN ('draft', 'posted', 'reversed', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid', 'overdue')),
  posted_snapshot JSONB,
  posted_at TIMESTAMPTZ,
  posted_by UUID REFERENCES auth.users(id),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, financial_year, invoice_number)
);

CREATE TABLE public.purchase_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchase_invoice_id UUID NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  material_id UUID REFERENCES public.materials(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  hsn_code TEXT,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  rate NUMERIC(14,4) NOT NULL CHECK (rate >= 0),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  line_subtotal NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * rate, 2)) STORED,
  line_tax NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(ROUND(quantity * rate, 2) * tax_rate / 100.0, 2)) STORED,
  line_total NUMERIC(14,2) GENERATED ALWAYS AS (ROUND(quantity * rate, 2) + ROUND(ROUND(quantity * rate, 2) * tax_rate / 100.0, 2)) STORED
);

-- Expense Bills (Trip-level when trip_id IS NOT NULL; General business overhead when trip_id IS NULL)
CREATE TABLE public.expense_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  bill_number TEXT NOT NULL,
  expense_scope TEXT NOT NULL CHECK (expense_scope IN ('trip', 'general')),
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vendor_name TEXT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(14,2) GENERATED ALWAYS AS (amount + tax_amount) STORED,
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid')),
  receipt_storage_path TEXT,
  idempotency_key TEXT,
  submitted_by UUID NOT NULL REFERENCES auth.users(id),
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, bill_number)
);

CREATE UNIQUE INDEX idx_expense_idempotency
  ON public.expense_bills(organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE public.expense_bill_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  expense_bill_id UUID NOT NULL REFERENCES public.expense_bills(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0)
);

-- Settlements: Payments, Advances, Allocations
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  payment_number TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
  party_type TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier', 'employee', 'other')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE RESTRICT,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('bank_transfer', 'upi', 'cheque', 'cash', 'card', 'other')),
  reference_number TEXT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  allocated_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  unallocated_amount NUMERIC(14,2) GENERATED ALWAYS AS (amount - allocated_amount) STORED,
  is_advance BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, payment_number)
);

CREATE UNIQUE INDEX idx_payment_idempotency
  ON public.payments(organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  sales_invoice_id UUID REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
  purchase_invoice_id UUID REFERENCES public.purchase_invoices(id) ON DELETE RESTRICT,
  expense_bill_id UUID REFERENCES public.expense_bills(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(14,2) NOT NULL CHECK (allocated_amount > 0),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (CASE WHEN sales_invoice_id IS NOT NULL THEN 1 ELSE 0 END +
     CASE WHEN purchase_invoice_id IS NOT NULL THEN 1 ELSE 0 END +
     CASE WHEN expense_bill_id IS NOT NULL THEN 1 ELSE 0 END) = 1
  )
);

CREATE TABLE public.advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  party_type TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier', 'driver')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE RESTRICT,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  employee_id UUID REFERENCES public.employees(id) ON DELETE RESTRICT,
  original_amount NUMERIC(14,2) NOT NULL CHECK (original_amount > 0),
  remaining_amount NUMERIC(14,2) NOT NULL CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partially_adjusted', 'adjusted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  note_number TEXT NOT NULL,
  sales_invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
  note_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, note_number)
);

CREATE TABLE public.debit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  note_number TEXT NOT NULL,
  purchase_invoice_id UUID NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE RESTRICT,
  note_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, note_number)
);

-- Governance
CREATE TABLE public.approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('expense', 'invoice_reversal', 'rate_override', 'attendance_correction', 'salary_change')),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  requested_by UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  decision_notes TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  previous_values JSONB,
  new_values JSONB,
  approval_request_id UUID REFERENCES public.approval_requests(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.notification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_href TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Immutability Triggers: Posted invoices cannot be silently edited or deleted
CREATE OR REPLACE FUNCTION public.prevent_posted_invoice_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.document_status IN ('posted', 'reversed') THEN
      RAISE EXCEPTION 'Posted or reversed invoices cannot be deleted. Use a credit/debit note or reversal.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.document_status IN ('posted', 'reversed') THEN
    -- Allow only system-controlled payment settlement updates (paid_amount, payment_status) or status transition posted -> reversed
    IF NEW.invoice_number <> OLD.invoice_number
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.subtotal <> OLD.subtotal
       OR NEW.tax_amount <> OLD.tax_amount
       OR NEW.total_amount <> OLD.total_amount
       OR (OLD.document_status = 'posted' AND NEW.document_status NOT IN ('posted', 'reversed'))
       OR (OLD.document_status = 'reversed' AND NEW.document_status <> 'reversed') THEN
      RAISE EXCEPTION 'Posted invoices are immutable. Issue a credit/debit note or reversal instead.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sales_invoice_immutability
  BEFORE UPDATE OR DELETE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_invoice_mutation();

-- Audit log immutability
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified or deleted.';
END;
$$;

CREATE TRIGGER trg_audit_log_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Indexes
CREATE INDEX idx_sales_inv_org_date ON public.sales_invoices(organization_id, invoice_date DESC);
CREATE INDEX idx_purchase_inv_org_date ON public.purchase_invoices(organization_id, invoice_date DESC);
CREATE INDEX idx_expense_bills_org ON public.expense_bills(organization_id, expense_date DESC);
CREATE INDEX idx_payments_org ON public.payments(organization_id, payment_date DESC);
CREATE INDEX idx_audit_logs_org ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_notifications_user ON public.notification_records(recipient_user_id, is_read, created_at DESC);

-- Enable RLS
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_trip_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_records ENABLE ROW LEVEL SECURITY;

-- Financial & Governance RLS Policies
CREATE POLICY "Org members view sequences" ON public.document_sequences FOR SELECT USING (public.is_org_member(organization_id));

CREATE POLICY "Accounts view sales_invoices" ON public.sales_invoices FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Accounts create sales_invoices" ON public.sales_invoices FOR INSERT WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.create'));
CREATE POLICY "Accounts update sales_invoices" ON public.sales_invoices FOR UPDATE USING (public.has_org_permission(organization_id, 'accounts.invoices.create') OR public.has_org_permission(organization_id, 'accounts.invoices.post')) WITH CHECK (public.is_org_member(organization_id));

CREATE POLICY "Accounts view sales_invoice_items" ON public.sales_invoice_items FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Accounts manage sales_invoice_items" ON public.sales_invoice_items FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.create')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.create'));

CREATE POLICY "Accounts view trip_allocations" ON public.invoice_trip_allocations FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view') OR public.has_org_permission(organization_id, 'operations.trips.view'));
CREATE POLICY "Accounts manage trip_allocations" ON public.invoice_trip_allocations FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.create')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.create'));

CREATE POLICY "Accounts view purchase_invoices" ON public.purchase_invoices FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Accounts manage purchase_invoices" ON public.purchase_invoices FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.create')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.create'));

CREATE POLICY "Accounts view purchase_invoice_items" ON public.purchase_invoice_items FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Accounts manage purchase_invoice_items" ON public.purchase_invoice_items FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.create')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.create'));

CREATE POLICY "Expenses view" ON public.expense_bills FOR SELECT USING (
  public.has_org_permission(organization_id, 'accounts.expenses.view')
  OR submitted_by = auth.uid()
);
CREATE POLICY "Expenses submit" ON public.expense_bills FOR INSERT WITH CHECK (
  public.has_org_permission(organization_id, 'accounts.expenses.submit')
  OR public.has_org_permission(organization_id, 'accounts.expenses.approve')
);
CREATE POLICY "Expenses approve update" ON public.expense_bills FOR UPDATE USING (public.has_org_permission(organization_id, 'accounts.expenses.approve')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.expenses.approve'));

CREATE POLICY "Expense items view" ON public.expense_bill_items FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.expenses.view'));
CREATE POLICY "Expense items insert" ON public.expense_bill_items FOR INSERT WITH CHECK (public.has_org_permission(organization_id, 'accounts.expenses.submit'));

CREATE POLICY "Payments view" ON public.payments FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.payments.view'));
CREATE POLICY "Payments manage" ON public.payments FOR ALL USING (public.has_org_permission(organization_id, 'accounts.payments.manage')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.payments.manage'));

CREATE POLICY "Payment allocations view" ON public.payment_allocations FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.payments.view'));
CREATE POLICY "Payment allocations manage" ON public.payment_allocations FOR ALL USING (public.has_org_permission(organization_id, 'accounts.payments.manage')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.payments.manage'));

CREATE POLICY "Advances view" ON public.advances FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.payments.view'));
CREATE POLICY "Advances manage" ON public.advances FOR ALL USING (public.has_org_permission(organization_id, 'accounts.payments.manage')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.payments.manage'));

CREATE POLICY "Credit notes view" ON public.credit_notes FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Credit notes manage" ON public.credit_notes FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.reverse')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.reverse'));

CREATE POLICY "Debit notes view" ON public.debit_notes FOR SELECT USING (public.has_org_permission(organization_id, 'accounts.invoices.view'));
CREATE POLICY "Debit notes manage" ON public.debit_notes FOR ALL USING (public.has_org_permission(organization_id, 'accounts.invoices.reverse')) WITH CHECK (public.has_org_permission(organization_id, 'accounts.invoices.reverse'));

CREATE POLICY "Approvals view" ON public.approval_requests FOR SELECT USING (public.has_org_permission(organization_id, 'approvals.manage') OR requested_by = auth.uid());
CREATE POLICY "Approvals insert" ON public.approval_requests FOR INSERT WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY "Approvals manage" ON public.approval_requests FOR UPDATE USING (public.has_org_permission(organization_id, 'approvals.manage')) WITH CHECK (public.has_org_permission(organization_id, 'approvals.manage'));

CREATE POLICY "Audit logs view" ON public.audit_logs FOR SELECT USING (public.has_org_permission(organization_id, 'audit.view'));
CREATE POLICY "Audit logs insert" ON public.audit_logs FOR INSERT WITH CHECK (public.is_org_member(organization_id));

CREATE POLICY "Notifications own view" ON public.notification_records FOR SELECT USING (recipient_user_id = auth.uid());
CREATE POLICY "Notifications own update" ON public.notification_records FOR UPDATE USING (recipient_user_id = auth.uid()) WITH CHECK (recipient_user_id = auth.uid());
CREATE POLICY "Notifications insert" ON public.notification_records FOR INSERT WITH CHECK (public.is_org_member(organization_id));
-- Migration 004: Atomic Transactional Functions & Private Storage Buckets

-- 1. Atomic Document Numbering (Concurrency-safe via FOR UPDATE)
CREATE OR REPLACE FUNCTION public.next_document_number(
  p_org_id UUID,
  p_doc_type TEXT,
  p_fy TEXT,
  p_default_prefix TEXT DEFAULT 'DOC'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_seq BIGINT;
  v_prefix TEXT;
  v_padding INTEGER;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Access denied for organization %', p_org_id;
  END IF;

  INSERT INTO public.document_sequences (organization_id, document_type, financial_year, prefix, current_value, padding)
  VALUES (p_org_id, p_doc_type, p_fy, p_default_prefix, 0, 4)
  ON CONFLICT (organization_id, document_type, financial_year) DO NOTHING;

  SELECT current_value + 1, prefix, padding
  INTO v_seq, v_prefix, v_padding
  FROM public.document_sequences
  WHERE organization_id = p_org_id
    AND document_type = p_doc_type
    AND financial_year = p_fy
  FOR UPDATE;

  UPDATE public.document_sequences
  SET current_value = v_seq
  WHERE organization_id = p_org_id
    AND document_type = p_doc_type
    AND financial_year = p_fy;

  RETURN v_prefix || '-' || p_fy || '-' || LPAD(v_seq::TEXT, v_padding, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_document_number(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_document_number(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 2. Bootstrap New Organization with Default Roles, Permissions, Head Office & Units
CREATE OR REPLACE FUNCTION public.bootstrap_organization(
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_branch_name TEXT DEFAULT 'Head Office',
  p_branch_code TEXT DEFAULT 'HO'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_org_id UUID;
  v_branch_id UUID;
  v_owner_role_id UUID;
  v_dispatcher_role_id UUID;
  v_accountant_role_id UUID;
  v_fleet_role_id UUID;
  v_hr_role_id UUID;
  v_driver_role_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.organizations (name, legal_name, gstin)
  VALUES (p_name, COALESCE(p_legal_name, p_name), p_gstin)
  RETURNING id INTO v_org_id;

  INSERT INTO public.branches (organization_id, name, code, is_head_office)
  VALUES (v_org_id, p_branch_name, p_branch_code, TRUE)
  RETURNING id INTO v_branch_id;

  -- Create standard roles
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'owner', 'Owner / Super Admin', 'Full business access') RETURNING id INTO v_owner_role_id;
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'dispatcher', 'Dispatcher', 'Orders, trips, vehicle/driver assignment, delivery verification') RETURNING id INTO v_dispatcher_role_id;
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'accountant', 'Accountant', 'Invoices, expenses, payments, financial reports') RETURNING id INTO v_accountant_role_id;
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'fleet_manager', 'Fleet Manager', 'Vehicles, fuel, maintenance, documents') RETURNING id INTO v_fleet_role_id;
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'hr_manager', 'HR Manager', 'Employees, attendance, leave, salary, payroll') RETURNING id INTO v_hr_role_id;
  INSERT INTO public.roles (organization_id, slug, name, description) VALUES
    (v_org_id, 'driver', 'Driver', 'Mobile driver portal: attendance, trips, expenses') RETURNING id INTO v_driver_role_id;

  -- Dispatcher permissions
  INSERT INTO public.role_permissions (role_id, permission_key) VALUES
    (v_dispatcher_role_id, 'dashboard.view'),
    (v_dispatcher_role_id, 'operations.orders.view'),
    (v_dispatcher_role_id, 'operations.orders.manage'),
    (v_dispatcher_role_id, 'operations.trips.view'),
    (v_dispatcher_role_id, 'operations.trips.create'),
    (v_dispatcher_role_id, 'operations.trips.assign'),
    (v_dispatcher_role_id, 'operations.trips.cancel'),
    (v_dispatcher_role_id, 'operations.deliveries.verify'),
    (v_dispatcher_role_id, 'operations.rates.view'),
    (v_dispatcher_role_id, 'fleet.vehicles.view'),
    (v_dispatcher_role_id, 'reports.operational.view');

  -- Accountant permissions (explicitly excludes hr.salary.view)
  INSERT INTO public.role_permissions (role_id, permission_key) VALUES
    (v_accountant_role_id, 'dashboard.view'),
    (v_accountant_role_id, 'operations.trips.view'),
    (v_accountant_role_id, 'operations.rates.view'),
    (v_accountant_role_id, 'accounts.invoices.view'),
    (v_accountant_role_id, 'accounts.invoices.create'),
    (v_accountant_role_id, 'accounts.invoices.post'),
    (v_accountant_role_id, 'accounts.invoices.reverse'),
    (v_accountant_role_id, 'accounts.expenses.view'),
    (v_accountant_role_id, 'accounts.expenses.approve'),
    (v_accountant_role_id, 'accounts.payments.view'),
    (v_accountant_role_id, 'accounts.payments.manage'),
    (v_accountant_role_id, 'reports.financial.view'),
    (v_accountant_role_id, 'reports.export');

  -- Fleet Manager permissions
  INSERT INTO public.role_permissions (role_id, permission_key) VALUES
    (v_fleet_role_id, 'dashboard.view'),
    (v_fleet_role_id, 'fleet.vehicles.view'),
    (v_fleet_role_id, 'fleet.vehicles.manage'),
    (v_fleet_role_id, 'fleet.fuel.manage'),
    (v_fleet_role_id, 'fleet.maintenance.manage'),
    (v_fleet_role_id, 'reports.fleet.view'),
    (v_fleet_role_id, 'reports.export');

  -- HR Manager permissions
  INSERT INTO public.role_permissions (role_id, permission_key) VALUES
    (v_hr_role_id, 'dashboard.view'),
    (v_hr_role_id, 'people.employees.view'),
    (v_hr_role_id, 'people.employees.manage'),
    (v_hr_role_id, 'people.attendance.view'),
    (v_hr_role_id, 'people.attendance.correct'),
    (v_hr_role_id, 'people.leave.manage'),
    (v_hr_role_id, 'hr.salary.view'),
    (v_hr_role_id, 'hr.salary.manage'),
    (v_hr_role_id, 'hr.payroll.manage'),
    (v_hr_role_id, 'reports.hr.view'),
    (v_hr_role_id, 'reports.export');

  -- Driver permissions (strictly scoped)
  INSERT INTO public.role_permissions (role_id, permission_key) VALUES
    (v_driver_role_id, 'people.attendance.self'),
    (v_driver_role_id, 'operations.deliveries.submit'),
    (v_driver_role_id, 'accounts.expenses.submit');

  -- Add creator as Owner
  INSERT INTO public.organization_members (organization_id, user_id, role_id, branch_id, status)
  VALUES (v_org_id, v_user_id, v_owner_role_id, v_branch_id, 'active');

  UPDATE public.profiles
  SET default_organization_id = COALESCE(default_organization_id, v_org_id)
  WHERE id = v_user_id;

  -- Seed standard units
  INSERT INTO public.units (organization_id, code, name) VALUES
    (v_org_id, 'MT', 'Metric Ton'),
    (v_org_id, 'CFT', 'Cubic Feet'),
    (v_org_id, 'LOAD', 'Truck Load'),
    (v_org_id, 'TRIP', 'Per Trip');

  -- Audit log
  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (v_org_id, v_user_id, 'organization.created', 'organization', v_org_id, jsonb_build_object('name', p_name));

  RETURN v_org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_organization(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bootstrap_organization(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 3. Atomic Payment Allocation across Multiple Invoices
CREATE OR REPLACE FUNCTION public.allocate_payment_to_invoices(
  p_org_id UUID,
  p_payment_id UUID,
  p_allocations JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_payment public.payments%ROWTYPE;
  v_item JSONB;
  v_inv_id UUID;
  v_amt NUMERIC(14,2);
  v_total_new NUMERIC(14,2) := 0;
  v_inv public.sales_invoices%ROWTYPE;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.payments.manage') THEN
    RAISE EXCEPTION 'Permission denied: accounts.payments.manage';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND organization_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_inv_id := (v_item->>'sales_invoice_id')::UUID;
    v_amt := ROUND((v_item->>'amount')::NUMERIC, 2);
    IF v_amt <= 0 THEN
      RAISE EXCEPTION 'Allocation amount must be positive';
    END IF;
    v_total_new := v_total_new + v_amt;

    SELECT * INTO v_inv
    FROM public.sales_invoices
    WHERE id = v_inv_id AND organization_id = p_org_id
    FOR UPDATE;

    IF NOT FOUND OR v_inv.document_status <> 'posted' THEN
      RAISE EXCEPTION 'Sales invoice % must exist and be posted', v_inv_id;
    END IF;

    IF v_inv.paid_amount + v_amt > v_inv.total_amount THEN
      RAISE EXCEPTION 'Allocation exceeds remaining balance on invoice %', v_inv.invoice_number;
    END IF;

    INSERT INTO public.payment_allocations (organization_id, payment_id, sales_invoice_id, allocated_amount, created_by)
    VALUES (p_org_id, p_payment_id, v_inv_id, v_amt, v_user_id);

    UPDATE public.sales_invoices
    SET
      paid_amount = paid_amount + v_amt,
      payment_status = CASE
        WHEN paid_amount + v_amt >= total_amount THEN 'paid'
        ELSE 'partially_paid'
      END,
      updated_at = now()
    WHERE id = v_inv_id;
  END LOOP;

  IF v_payment.allocated_amount + v_total_new > v_payment.amount THEN
    RAISE EXCEPTION 'Total allocation exceeds payment amount';
  END IF;

  UPDATE public.payments
  SET allocated_amount = allocated_amount + v_total_new
  WHERE id = p_payment_id;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (p_org_id, v_user_id, 'payment.allocated', 'payment', p_payment_id, p_allocations);
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_payment_to_invoices(UUID, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allocate_payment_to_invoices(UUID, UUID, JSONB) TO authenticated;

-- 4. Private Storage Buckets for Sensitive Business Documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('delivery-documents', 'delivery-documents', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('expense-receipts', 'expense-receipts', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('vehicle-documents', 'vehicle-documents', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('employee-documents', 'employee-documents', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated org members upload to private buckets"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('delivery-documents', 'expense-receipts', 'vehicle-documents', 'employee-documents')
    AND public.is_org_member((storage.foldername(name))[1]::UUID)
  );

CREATE POLICY "Authenticated org members read own org private buckets"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id IN ('delivery-documents', 'expense-receipts', 'vehicle-documents', 'employee-documents')
    AND public.is_org_member((storage.foldername(name))[1]::UUID)
  );

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

-- Migration 005: Phase 1 Security & Data Integrity Hardening
-- Rollback script: supabase/rollbacks/20261226000005_security_and_integrity_hardening.rollback.sql

-- ============================================================================
-- 1. TRIPS: Remove broad driver UPDATE; add narrow driver_start_trip RPC
-- ============================================================================
DROP POLICY IF EXISTS "Trips update" ON public.trips;
CREATE POLICY "Trips update authorized" ON public.trips
  FOR UPDATE USING (
    public.has_org_permission(organization_id, 'operations.trips.assign')
    OR public.has_org_permission(organization_id, 'operations.deliveries.verify')
    OR public.has_org_permission(organization_id, 'operations.trips.cancel')
  )
  WITH CHECK (public.is_org_member(organization_id));

CREATE OR REPLACE FUNCTION public.driver_start_trip(p_trip_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_trip public.trips%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT t.* INTO v_trip
  FROM public.trips t
  JOIN public.employees e ON e.id = t.driver_id
  WHERE t.id = p_trip_id
    AND e.user_id = v_user_id
    AND t.operational_status = 'assigned'
  FOR UPDATE OF t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assigned trip not found for this driver';
  END IF;

  UPDATE public.trips
  SET operational_status = 'in_progress',
      updated_at = now()
  WHERE id = p_trip_id;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, previous_values, new_values)
  VALUES (
    v_trip.organization_id,
    v_user_id,
    'trip.started',
    'trip',
    p_trip_id,
    jsonb_build_object('operational_status', 'assigned'),
    jsonb_build_object('operational_status', 'in_progress')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.driver_start_trip(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.driver_start_trip(UUID) TO authenticated;

-- ============================================================================
-- 2. EXPENSE_BILLS: Force safe defaults on INSERT via trigger & policy
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_expense_bill_insert_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.approval_status := 'pending';
  NEW.paid_amount := 0.00;
  NEW.payment_status := 'unpaid';
  NEW.approved_by := NULL;
  NEW.approved_at := NULL;
  NEW.rejection_reason := NULL;
  NEW.submitted_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_bill_insert_defaults ON public.expense_bills;
CREATE TRIGGER trg_expense_bill_insert_defaults
  BEFORE INSERT ON public.expense_bills
  FOR EACH ROW EXECUTE FUNCTION public.enforce_expense_bill_insert_defaults();

-- ============================================================================
-- 3. DELIVERIES: Restrict submitter INSERT to own assigned trip & 'submitted'
-- ============================================================================
DROP POLICY IF EXISTS "Deliveries submit" ON public.deliveries;
CREATE POLICY "Deliveries submit" ON public.deliveries
  FOR INSERT WITH CHECK (
    public.has_org_permission(organization_id, 'operations.deliveries.verify')
    OR (
      public.has_org_permission(organization_id, 'operations.deliveries.submit')
      AND EXISTS (
        SELECT 1
        FROM public.trips t
        JOIN public.employees e ON e.id = t.driver_id
        WHERE t.id = deliveries.trip_id
          AND t.organization_id = deliveries.organization_id
          AND e.organization_id = deliveries.organization_id
          AND e.user_id = auth.uid()
          AND t.operational_status IN ('assigned', 'in_progress')
      )
    )
  );

CREATE OR REPLACE FUNCTION public.enforce_delivery_insert_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.has_org_permission(NEW.organization_id, 'operations.deliveries.verify') THEN
    NEW.verification_status := 'submitted';
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
  END IF;
  NEW.submitted_by := COALESCE(auth.uid(), NEW.submitted_by);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_insert_defaults ON public.deliveries;
CREATE TRIGGER trg_delivery_insert_defaults
  BEFORE INSERT ON public.deliveries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_delivery_insert_defaults();

-- ============================================================================
-- 4. STORAGE: Per-bucket, per-permission, per-owner policies (SELECT/INSERT/UPDATE/DELETE)
-- ============================================================================
DROP POLICY IF EXISTS "Authenticated org members upload to private buckets" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated org members read own org private buckets" ON storage.objects;

-- delivery-documents
CREATE POLICY "Delivery docs select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'delivery-documents'
    AND (
      public.has_org_permission((storage.foldername(name))[1]::UUID, 'operations.trips.view')
      OR owner = auth.uid()
    )
  );
CREATE POLICY "Delivery docs insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-documents'
    AND (
      public.has_org_permission((storage.foldername(name))[1]::UUID, 'operations.deliveries.submit')
      OR public.has_org_permission((storage.foldername(name))[1]::UUID, 'operations.deliveries.verify')
    )
  );
CREATE POLICY "Delivery docs delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'delivery-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'operations.deliveries.verify')
  );

-- expense-receipts
CREATE POLICY "Expense receipts select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND (
      public.has_org_permission((storage.foldername(name))[1]::UUID, 'accounts.expenses.view')
      OR owner = auth.uid()
    )
  );
CREATE POLICY "Expense receipts insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'expense-receipts'
    AND (
      public.has_org_permission((storage.foldername(name))[1]::UUID, 'accounts.expenses.submit')
      OR public.has_org_permission((storage.foldername(name))[1]::UUID, 'accounts.expenses.approve')
    )
  );
CREATE POLICY "Expense receipts delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'accounts.expenses.approve')
  );

-- vehicle-documents
CREATE POLICY "Vehicle docs select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'vehicle-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'fleet.vehicles.view')
  );
CREATE POLICY "Vehicle docs insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vehicle-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'fleet.vehicles.manage')
  );
CREATE POLICY "Vehicle docs update" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'vehicle-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'fleet.vehicles.manage')
  );
CREATE POLICY "Vehicle docs delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'vehicle-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'fleet.vehicles.manage')
  );

-- employee-documents (restricted: drivers cannot read other employees' docs)
CREATE POLICY "Employee docs select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND (
      public.has_org_permission((storage.foldername(name))[1]::UUID, 'people.employees.view')
      OR owner = auth.uid()
    )
  );
CREATE POLICY "Employee docs insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'people.employees.manage')
  );
CREATE POLICY "Employee docs update" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'people.employees.manage')
  );
CREATE POLICY "Employee docs delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.has_org_permission((storage.foldername(name))[1]::UUID, 'people.employees.manage')
  );

-- ============================================================================
-- 5. GOVERNANCE: Block forged client INSERTs on audit_logs, notifications, approvals
-- ============================================================================
DROP POLICY IF EXISTS "Audit logs insert" ON public.audit_logs;
DROP POLICY IF EXISTS "Notifications insert" ON public.notification_records;
DROP POLICY IF EXISTS "Approvals insert" ON public.approval_requests;

-- Controlled approval creation RPC
CREATE OR REPLACE FUNCTION public.create_approval_request(
  p_org_id UUID,
  p_request_type TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_id UUID;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  INSERT INTO public.approval_requests (
    organization_id, request_type, entity_type, entity_id, requested_by, status, payload
  ) VALUES (
    p_org_id, p_request_type, p_entity_type, p_entity_id, v_user_id, 'pending', COALESCE(p_payload, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values, approval_request_id)
  VALUES (p_org_id, v_user_id, 'approval.requested', p_entity_type, p_entity_id, p_payload, v_id);

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_approval_request(UUID, TEXT, TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_approval_request(UUID, TEXT, TEXT, UUID, JSONB) TO authenticated;

-- ============================================================================
-- 6. COMPOSITE FOREIGN KEYS (organization_id, id) TO PREVENT CROSS-TENANT REFS
-- ============================================================================
ALTER TABLE public.customers ADD CONSTRAINT uq_customers_org_id UNIQUE (organization_id, id);
ALTER TABLE public.suppliers ADD CONSTRAINT uq_suppliers_org_id UNIQUE (organization_id, id);
ALTER TABLE public.quarries ADD CONSTRAINT uq_quarries_org_id UNIQUE (organization_id, id);
ALTER TABLE public.materials ADD CONSTRAINT uq_materials_org_id UNIQUE (organization_id, id);
ALTER TABLE public.units ADD CONSTRAINT uq_units_org_id UNIQUE (organization_id, id);
ALTER TABLE public.vehicles ADD CONSTRAINT uq_vehicles_org_id UNIQUE (organization_id, id);
ALTER TABLE public.employees ADD CONSTRAINT uq_employees_org_id UNIQUE (organization_id, id);
ALTER TABLE public.roles ADD CONSTRAINT uq_roles_org_id UNIQUE (organization_id, id);
ALTER TABLE public.orders ADD CONSTRAINT uq_orders_org_id UNIQUE (organization_id, id);
ALTER TABLE public.trips ADD CONSTRAINT uq_trips_org_id UNIQUE (organization_id, id);
ALTER TABLE public.sales_invoices ADD CONSTRAINT uq_sales_invoices_org_id UNIQUE (organization_id, id);
ALTER TABLE public.purchase_invoices ADD CONSTRAINT uq_purchase_invoices_org_id UNIQUE (organization_id, id);
ALTER TABLE public.expense_bills ADD CONSTRAINT uq_expense_bills_org_id UNIQUE (organization_id, id);
ALTER TABLE public.payments ADD CONSTRAINT uq_payments_org_id UNIQUE (organization_id, id);

ALTER TABLE public.trips
  ADD CONSTRAINT fk_trips_customer_org FOREIGN KEY (organization_id, customer_id) REFERENCES public.customers(organization_id, id),
  ADD CONSTRAINT fk_trips_supplier_org FOREIGN KEY (organization_id, supplier_id) REFERENCES public.suppliers(organization_id, id),
  ADD CONSTRAINT fk_trips_material_org FOREIGN KEY (organization_id, material_id) REFERENCES public.materials(organization_id, id),
  ADD CONSTRAINT fk_trips_unit_org FOREIGN KEY (organization_id, unit_id) REFERENCES public.units(organization_id, id),
  ADD CONSTRAINT fk_trips_vehicle_org FOREIGN KEY (organization_id, vehicle_id) REFERENCES public.vehicles(organization_id, id),
  ADD CONSTRAINT fk_trips_driver_org FOREIGN KEY (organization_id, driver_id) REFERENCES public.employees(organization_id, id);

ALTER TABLE public.sales_invoices
  ADD CONSTRAINT fk_sales_inv_customer_org FOREIGN KEY (organization_id, customer_id) REFERENCES public.customers(organization_id, id);

ALTER TABLE public.purchase_invoices
  ADD CONSTRAINT fk_purchase_inv_supplier_org FOREIGN KEY (organization_id, supplier_id) REFERENCES public.suppliers(organization_id, id);

ALTER TABLE public.invoice_trip_allocations
  ADD CONSTRAINT fk_inv_trip_alloc_inv_org FOREIGN KEY (organization_id, sales_invoice_id) REFERENCES public.sales_invoices(organization_id, id),
  ADD CONSTRAINT fk_inv_trip_alloc_trip_org FOREIGN KEY (organization_id, trip_id) REFERENCES public.trips(organization_id, id);

ALTER TABLE public.organization_members
  ADD CONSTRAINT fk_org_members_role_org FOREIGN KEY (organization_id, role_id) REFERENCES public.roles(organization_id, id);

-- ============================================================================
-- 7. POSTED INVOICE IMMUTABILITY (Sales & Purchase + Items + Credit/Debit Notes)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prevent_posted_invoice_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_bypass TEXT := current_setting('app.bypass_invoice_lock', true);
BEGIN
  IF v_bypass = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.document_status IN ('posted', 'reversed') THEN
      RAISE EXCEPTION 'Posted or reversed invoices cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.document_status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'Posted invoices are immutable. Use RPCs for settlement or credit/debit notes.';
  END IF;

  IF OLD.document_status = 'draft' AND NEW.document_status = 'posted' THEN
    RAISE EXCEPTION 'Invoices must be posted via the post_sales_invoice / post_purchase_invoice RPC.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchase_invoice_immutability ON public.purchase_invoices;
CREATE TRIGGER trg_purchase_invoice_immutability
  BEFORE UPDATE OR DELETE ON public.purchase_invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_invoice_mutation();

CREATE OR REPLACE FUNCTION public.prevent_posted_invoice_item_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_status TEXT;
  v_bypass TEXT := current_setting('app.bypass_invoice_lock', true);
BEGIN
  IF v_bypass = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'sales_invoice_items' THEN
    SELECT document_status INTO v_status FROM public.sales_invoices
    WHERE id = COALESCE(NEW.sales_invoice_id, OLD.sales_invoice_id);
  ELSE
    SELECT document_status INTO v_status FROM public.purchase_invoices
    WHERE id = COALESCE(NEW.purchase_invoice_id, OLD.purchase_invoice_id);
  END IF;

  IF v_status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'Line items of posted invoices cannot be modified or deleted.';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sales_invoice_items_lock ON public.sales_invoice_items;
CREATE TRIGGER trg_sales_invoice_items_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.sales_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_invoice_item_mutation();

DROP TRIGGER IF EXISTS trg_purchase_invoice_items_lock ON public.purchase_invoice_items;
CREATE TRIGGER trg_purchase_invoice_items_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_invoice_item_mutation();

CREATE OR REPLACE FUNCTION public.post_sales_invoice(p_org_id UUID, p_invoice_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_inv public.sales_invoices%ROWTYPE;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.invoices.post') THEN
    RAISE EXCEPTION 'Permission denied: accounts.invoices.post';
  END IF;

  SELECT * INTO v_inv FROM public.sales_invoices
  WHERE id = p_invoice_id AND organization_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND OR v_inv.document_status <> 'draft' THEN
    RAISE EXCEPTION 'Draft sales invoice not found';
  END IF;

  PERFORM set_config('app.bypass_invoice_lock', 'on', true);

  UPDATE public.sales_invoices
  SET document_status = 'posted',
      posted_at = now(),
      posted_by = v_user_id,
      posted_snapshot = to_jsonb(v_inv),
      updated_at = now()
  WHERE id = p_invoice_id;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (p_org_id, v_user_id, 'sales_invoice.posted', 'sales_invoice', p_invoice_id,
          jsonb_build_object('invoice_number', v_inv.invoice_number, 'total_amount', v_inv.total_amount));
END;
$$;

REVOKE ALL ON FUNCTION public.post_sales_invoice(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_sales_invoice(UUID, UUID) TO authenticated;

-- ============================================================================
-- 8 & 10. ATOMIC CONSOLIDATED INVOICING + INTERNAL DOCUMENT NUMBERING
-- ============================================================================
REVOKE ALL ON FUNCTION public.next_document_number(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.next_document_number(UUID, TEXT, TEXT, TEXT) FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_consolidated_sales_invoice(
  p_org_id UUID,
  p_customer_id UUID,
  p_invoice_date DATE,
  p_due_date DATE,
  p_trip_ids UUID[],
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (id UUID, invoice_number TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_org public.organizations%ROWTYPE;
  v_fy TEXT;
  v_inv_number TEXT;
  v_inv_id UUID;
  v_subtotal NUMERIC(14,2) := 0;
  v_tax NUMERIC(14,2) := 0;
  v_total NUMERIC(14,2) := 0;
  v_trip RECORD;
  v_already_billed NUMERIC(14,3);
  v_unbilled NUMERIC(14,3);
  v_line_sub NUMERIC(14,2);
  v_line_tax NUMERIC(14,2);
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.invoices.create') THEN
    RAISE EXCEPTION 'Permission denied: accounts.invoices.create';
  END IF;

  IF p_trip_ids IS NULL OR array_length(p_trip_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Select at least one trip to invoice';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE organizations.id = p_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  v_fy := 'FY' || RIGHT(
    CASE WHEN EXTRACT(MONTH FROM p_invoice_date) >= v_org.financial_year_start_month
         THEN EXTRACT(YEAR FROM p_invoice_date)::INT
         ELSE EXTRACT(YEAR FROM p_invoice_date)::INT - 1 END::TEXT, 2) || '-' ||
    RIGHT((
    CASE WHEN EXTRACT(MONTH FROM p_invoice_date) >= v_org.financial_year_start_month
         THEN EXTRACT(YEAR FROM p_invoice_date)::INT + 1
         ELSE EXTRACT(YEAR FROM p_invoice_date)::INT END)::TEXT, 2);

  -- Lock & validate every trip
  FOR v_trip IN
    SELECT t.*, m.name AS material_name, m.hsn_code, m.default_tax_rate
    FROM public.trips t
    JOIN public.materials m ON m.id = t.material_id
    WHERE t.id = ANY(p_trip_ids)
      AND t.organization_id = p_org_id
    FOR UPDATE OF t
  LOOP
    IF v_trip.customer_id <> p_customer_id THEN
      RAISE EXCEPTION 'Trip % belongs to a different customer', v_trip.trip_number;
    END IF;
    IF v_trip.operational_status = 'cancelled' THEN
      RAISE EXCEPTION 'Cancelled trip % cannot be billed', v_trip.trip_number;
    END IF;
    IF v_org.require_delivery_verification_before_billing AND v_trip.delivery_status <> 'verified' THEN
      RAISE EXCEPTION 'Trip % must have a verified delivery before billing', v_trip.trip_number;
    END IF;

    SELECT COALESCE(SUM(billed_quantity), 0) INTO v_already_billed
    FROM public.invoice_trip_allocations
    WHERE trip_id = v_trip.id AND organization_id = p_org_id;

    v_unbilled := v_trip.quantity - v_already_billed;
    IF v_unbilled <= 0 THEN
      RAISE EXCEPTION 'Trip % is already fully billed', v_trip.trip_number;
    END IF;
  END LOOP;

  -- Generate atomic invoice number internally
  INSERT INTO public.document_sequences (organization_id, document_type, financial_year, prefix, current_value, padding)
  VALUES (p_org_id, 'SALES_INVOICE', v_fy, 'INV', 0, 4)
  ON CONFLICT (organization_id, document_type, financial_year) DO NOTHING;

  UPDATE public.document_sequences
  SET current_value = current_value + 1
  WHERE organization_id = p_org_id AND document_type = 'SALES_INVOICE' AND financial_year = v_fy
  RETURNING prefix || '-' || v_fy || '-' || LPAD(current_value::TEXT, padding, '0')
  INTO v_inv_number;

  INSERT INTO public.sales_invoices (
    organization_id, invoice_number, financial_year, customer_id, invoice_date, due_date,
    currency_code, document_status, payment_status, notes, created_by
  ) VALUES (
    p_org_id, v_inv_number, v_fy, p_customer_id, p_invoice_date, p_due_date,
    v_org.currency_code, 'draft', 'unpaid', p_notes, v_user_id
  )
  RETURNING sales_invoices.id INTO v_inv_id;

  FOR v_trip IN
    SELECT t.*, m.name AS material_name, m.hsn_code, m.default_tax_rate
    FROM public.trips t
    JOIN public.materials m ON m.id = t.material_id
    WHERE t.id = ANY(p_trip_ids) AND t.organization_id = p_org_id
  LOOP
    SELECT COALESCE(SUM(billed_quantity), 0) INTO v_already_billed
    FROM public.invoice_trip_allocations
    WHERE trip_id = v_trip.id AND organization_id = p_org_id;

    v_unbilled := v_trip.quantity - v_already_billed;
    v_line_sub := ROUND(v_unbilled * v_trip.selling_rate_snapshot, 2);
    v_line_tax := ROUND(v_line_sub * COALESCE(v_trip.default_tax_rate, 0) / 100.0, 2);
    v_subtotal := v_subtotal + v_line_sub;
    v_tax := v_tax + v_line_tax;

    INSERT INTO public.sales_invoice_items (
      organization_id, sales_invoice_id, trip_id, material_id, description, hsn_code, quantity, rate, tax_rate
    ) VALUES (
      p_org_id, v_inv_id, v_trip.id, v_trip.material_id,
      v_trip.material_name || ' â€” Trip ' || v_trip.trip_number,
      v_trip.hsn_code, v_unbilled, v_trip.selling_rate_snapshot, COALESCE(v_trip.default_tax_rate, 0)
    );

    INSERT INTO public.invoice_trip_allocations (
      organization_id, sales_invoice_id, trip_id, billed_quantity, billed_amount
    ) VALUES (
      p_org_id, v_inv_id, v_trip.id, v_unbilled, v_line_sub
    );

    UPDATE public.trips
    SET billing_status = 'fully_billed', updated_at = now()
    WHERE trips.id = v_trip.id;
  END LOOP;

  v_total := v_subtotal + v_tax;

  UPDATE public.sales_invoices
  SET subtotal = v_subtotal, tax_amount = v_tax, total_amount = v_total
  WHERE sales_invoices.id = v_inv_id;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (p_org_id, v_user_id, 'sales_invoice.created', 'sales_invoice', v_inv_id,
          jsonb_build_object('invoice_number', v_inv_number, 'trip_ids', p_trip_ids, 'total_amount', v_total));

  RETURN QUERY SELECT v_inv_id, v_inv_number;
END;
$$;

REVOKE ALL ON FUNCTION public.create_consolidated_sales_invoice(UUID, UUID, DATE, DATE, UUID[], TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_consolidated_sales_invoice(UUID, UUID, DATE, DATE, UUID[], TEXT) TO authenticated;

-- ============================================================================
-- 9. PAYMENTS: Atomic record + allocate RPC, direction/party validation, no hard delete
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prevent_payment_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payments and allocations cannot be deleted. Issue a reversal instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_no_delete ON public.payments;
CREATE TRIGGER trg_payments_no_delete
  BEFORE DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_delete();

DROP TRIGGER IF EXISTS trg_payment_allocations_no_delete ON public.payment_allocations;
CREATE TRIGGER trg_payment_allocations_no_delete
  BEFORE DELETE ON public.payment_allocations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_delete();

CREATE OR REPLACE FUNCTION public.record_and_allocate_payment(
  p_org_id UUID,
  p_direction TEXT,
  p_party_type TEXT,
  p_customer_id UUID,
  p_supplier_id UUID,
  p_payment_date DATE,
  p_payment_mode TEXT,
  p_reference_number TEXT,
  p_amount NUMERIC,
  p_is_advance BOOLEAN,
  p_idempotency_key TEXT,
  p_allocations JSONB DEFAULT '[]'::jsonb
)
RETURNS TABLE (id UUID, payment_number TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing RECORD;
  v_fy TEXT;
  v_pay_number TEXT;
  v_pay_id UUID;
  v_item JSONB;
  v_inv_id UUID;
  v_amt NUMERIC(14,2);
  v_total_alloc NUMERIC(14,2) := 0;
  v_inv public.sales_invoices%ROWTYPE;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.payments.manage') THEN
    RAISE EXCEPTION 'Permission denied: accounts.payments.manage';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive';
  END IF;

  IF p_direction = 'incoming' AND p_party_type <> 'customer' THEN
    RAISE EXCEPTION 'Incoming payments must be from a customer';
  END IF;
  IF p_direction = 'outgoing' AND p_party_type NOT IN ('supplier', 'employee', 'other') THEN
    RAISE EXCEPTION 'Outgoing payments cannot have party_type customer';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT p.id, p.payment_number INTO v_existing
    FROM public.payments p
    WHERE p.organization_id = p_org_id AND p.idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN QUERY SELECT v_existing.id, v_existing.payment_number;
      RETURN;
    END IF;
  END IF;

  v_fy := 'FY' || RIGHT(EXTRACT(YEAR FROM p_payment_date)::INT::TEXT, 2);

  INSERT INTO public.document_sequences (organization_id, document_type, financial_year, prefix, current_value, padding)
  VALUES (p_org_id, 'PAYMENT', v_fy, 'PAY', 0, 4)
  ON CONFLICT (organization_id, document_type, financial_year) DO NOTHING;

  UPDATE public.document_sequences
  SET current_value = current_value + 1
  WHERE organization_id = p_org_id AND document_type = 'PAYMENT' AND financial_year = v_fy
  RETURNING prefix || '-' || v_fy || '-' || LPAD(current_value::TEXT, padding, '0')
  INTO v_pay_number;

  INSERT INTO public.payments (
    organization_id, payment_number, direction, party_type, customer_id, supplier_id,
    payment_date, payment_mode, reference_number, amount, is_advance, idempotency_key, created_by
  ) VALUES (
    p_org_id, v_pay_number, p_direction, p_party_type, p_customer_id, p_supplier_id,
    p_payment_date, p_payment_mode, p_reference_number, ROUND(p_amount, 2), COALESCE(p_is_advance, FALSE), p_idempotency_key, v_user_id
  )
  RETURNING payments.id INTO v_pay_id;

  IF COALESCE(p_is_advance, FALSE) THEN
    INSERT INTO public.advances (
      organization_id, payment_id, party_type, customer_id, supplier_id, original_amount, remaining_amount, status
    ) VALUES (
      p_org_id, v_pay_id, p_party_type, p_customer_id, p_supplier_id, ROUND(p_amount, 2), ROUND(p_amount, 2), 'open'
    );
  ELSIF jsonb_array_length(COALESCE(p_allocations, '[]'::jsonb)) > 0 THEN
    PERFORM set_config('app.bypass_invoice_lock', 'on', true);

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
    LOOP
      v_inv_id := (v_item->>'sales_invoice_id')::UUID;
      v_amt := ROUND((v_item->>'amount')::NUMERIC, 2);
      IF v_amt <= 0 THEN
        RAISE EXCEPTION 'Allocation amount must be positive';
      END IF;
      v_total_alloc := v_total_alloc + v_amt;

      SELECT * INTO v_inv FROM public.sales_invoices
      WHERE sales_invoices.id = v_inv_id AND organization_id = p_org_id
      FOR UPDATE;

      IF NOT FOUND OR v_inv.document_status <> 'posted' THEN
        RAISE EXCEPTION 'Sales invoice % must exist and be posted', v_inv_id;
      END IF;
      IF p_customer_id IS NOT NULL AND v_inv.customer_id <> p_customer_id THEN
        RAISE EXCEPTION 'Invoice % belongs to a different customer', v_inv.invoice_number;
      END IF;
      IF v_inv.paid_amount + v_amt > v_inv.total_amount THEN
        RAISE EXCEPTION 'Allocation exceeds remaining balance on invoice %', v_inv.invoice_number;
      END IF;

      INSERT INTO public.payment_allocations (organization_id, payment_id, sales_invoice_id, allocated_amount, created_by)
      VALUES (p_org_id, v_pay_id, v_inv_id, v_amt, v_user_id);

      UPDATE public.sales_invoices
      SET paid_amount = paid_amount + v_amt,
          payment_status = CASE WHEN paid_amount + v_amt >= total_amount THEN 'paid' ELSE 'partially_paid' END,
          updated_at = now()
      WHERE sales_invoices.id = v_inv_id;
    END LOOP;

    IF v_total_alloc > ROUND(p_amount, 2) THEN
      RAISE EXCEPTION 'Total allocation exceeds payment amount';
    END IF;

    UPDATE public.payments SET allocated_amount = v_total_alloc WHERE payments.id = v_pay_id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (p_org_id, v_user_id, 'payment.recorded', 'payment', v_pay_id,
          jsonb_build_object('payment_number', v_pay_number, 'amount', p_amount, 'allocations', p_allocations));

  RETURN QUERY SELECT v_pay_id, v_pay_number;
END;
$$;

REVOKE ALL ON FUNCTION public.record_and_allocate_payment(UUID, TEXT, TEXT, UUID, UUID, DATE, TEXT, TEXT, NUMERIC, BOOLEAN, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_and_allocate_payment(UUID, TEXT, TEXT, UUID, UUID, DATE, TEXT, TEXT, NUMERIC, BOOLEAN, TEXT, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
-- Migration 006: Phase 3 Speed â€” Single-RPC Tenant Context, SQL Dashboard KPIs, and Indexes
-- Rollback: supabase/rollbacks/20261226000006_speed_indexes_and_sql_kpis.rollback.sql

-- 1. Single-RPC Tenant Context (eliminates sequential auth/permission waterfalls)
CREATE OR REPLACE FUNCTION public.get_my_tenant_context()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  organization_id UUID,
  organization_name TEXT,
  currency_code TEXT,
  branch_id UUID,
  role_slug TEXT,
  role_name TEXT,
  permissions TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH me AS (
    SELECT (SELECT auth.uid()) AS uid
  ),
  mem AS (
    SELECT
      om.id AS member_id,
      om.user_id,
      om.organization_id,
      om.branch_id,
      o.name AS organization_name,
      o.currency_code,
      r.id AS role_id,
      r.slug AS role_slug,
      r.name AS role_name
    FROM public.organization_members om
    JOIN me ON me.uid = om.user_id
    JOIN public.organizations o ON o.id = om.organization_id
    JOIN public.roles r ON r.id = om.role_id
    WHERE om.status = 'active'
    LIMIT 1
  ),
  perms AS (
    SELECT COALESCE(array_agg(DISTINCT k), ARRAY[]::TEXT[]) AS keys
    FROM (
      SELECT rp.permission_key AS k
      FROM mem
      JOIN public.role_permissions rp ON rp.role_id = mem.role_id
      UNION
      SELECT mp.permission_key AS k
      FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.effect = 'allow'
    ) granted
    WHERE NOT EXISTS (
      SELECT 1 FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.permission_key = granted.k AND mp.effect = 'deny'
    )
  )
  SELECT
    mem.user_id,
    COALESCE(p.email, '')::TEXT,
    COALESCE(p.full_name, p.email, 'User')::TEXT,
    mem.organization_id,
    mem.organization_name,
    mem.currency_code,
    mem.branch_id,
    mem.role_slug,
    mem.role_name,
    perms.keys
  FROM mem
  LEFT JOIN public.profiles p ON p.id = mem.user_id
  CROSS JOIN perms;
$$;

REVOKE ALL ON FUNCTION public.get_my_tenant_context() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_tenant_context() TO authenticated;

-- 2. SQL-Side Dashboard KPIs (avoids 1000-row Supabase cap and JS float aggregation)
CREATE OR REPLACE FUNCTION public.get_dashboard_kpis(
  p_org_id UUID,
  p_today DATE DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::DATE
)
RETURNS TABLE (
  todays_trips BIGINT,
  pending_trips BIGINT,
  completed_deliveries BIGINT,
  pending_confirmations BIGINT,
  active_vehicles BIGINT,
  available_vehicles BIGINT,
  total_sales NUMERIC(14,2),
  purchase_expenses NUMERIC(14,2),
  receivables NUMERIC(14,2),
  payables NUMERIC(14,2),
  overdue_invoices BIGINT,
  pending_approvals BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = p_org_id AND t.trip_date = p_today),
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = p_org_id AND t.operational_status IN ('draft', 'assigned', 'in_progress')),
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = p_org_id AND t.operational_status = 'delivered' AND t.delivery_status = 'verified'),
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = p_org_id AND t.delivery_status = 'submitted'),
    (SELECT COUNT(*) FROM public.vehicles v WHERE v.organization_id = p_org_id AND v.is_active AND v.availability_status = 'on_trip'),
    (SELECT COUNT(*) FROM public.vehicles v WHERE v.organization_id = p_org_id AND v.is_active AND v.availability_status = 'available'),
    CASE WHEN public.has_org_permission(p_org_id, 'accounts.invoices.view')
      THEN COALESCE((SELECT SUM(si.total_amount) FROM public.sales_invoices si WHERE si.organization_id = p_org_id AND si.document_status = 'posted'), 0.00)
      ELSE 0.00 END,
    CASE WHEN public.has_org_permission(p_org_id, 'accounts.invoices.view')
      THEN COALESCE((SELECT SUM(pi.total_amount) FROM public.purchase_invoices pi WHERE pi.organization_id = p_org_id AND pi.document_status = 'posted'), 0.00)
      ELSE 0.00 END,
    CASE WHEN public.has_org_permission(p_org_id, 'accounts.invoices.view')
      THEN COALESCE((SELECT SUM(si.balance_amount) FROM public.sales_invoices si WHERE si.organization_id = p_org_id AND si.document_status = 'posted'), 0.00)
      ELSE 0.00 END,
    CASE WHEN public.has_org_permission(p_org_id, 'accounts.invoices.view')
      THEN COALESCE((SELECT SUM(pi.balance_amount) FROM public.purchase_invoices pi WHERE pi.organization_id = p_org_id AND pi.document_status = 'posted'), 0.00)
      ELSE 0.00 END,
    CASE WHEN public.has_org_permission(p_org_id, 'accounts.invoices.view')
      THEN (SELECT COUNT(*) FROM public.sales_invoices si WHERE si.organization_id = p_org_id AND si.document_status = 'posted' AND si.balance_amount > 0 AND si.due_date < p_today)
      ELSE 0 END,
    (SELECT COUNT(*) FROM public.approval_requests ar WHERE ar.organization_id = p_org_id AND ar.status = 'pending');
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_kpis(UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_kpis(UUID, DATE) TO authenticated;

-- 3. Performance Indexes for RLS predicates, Foreign Keys, and List Sorts
CREATE INDEX IF NOT EXISTS idx_org_members_user_active ON public.organization_members(user_id, status) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_role_perms_role ON public.role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_employees_org_user ON public.employees(organization_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_org_active ON public.vehicles(organization_id, availability_status) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_sales_inv_org_posted ON public.sales_invoices(organization_id, document_status, due_date) WHERE document_status = 'posted';
CREATE INDEX IF NOT EXISTS idx_purchase_inv_org_posted ON public.purchase_invoices(organization_id, document_status) WHERE document_status = 'posted';
CREATE INDEX IF NOT EXISTS idx_approvals_org_pending ON public.approval_requests(organization_id, status) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_trips_org_created_desc ON public.trips(organization_id, trip_date DESC, created_at DESC);

NOTIFY pgrst, 'reload schema';

-- === MIGRATION 007 ===

-- Migration 007: Platform Superadmin, Company Limits & Usage Tracking, and Isolated Owner Provisioning
-- Rollback: supabase/rollbacks/20261226000007_platform_superadmin_and_limits.rollback.sql

-- 1. Platform Admins table (strictly separate from tenant organization_members)
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins view self" ON public.platform_admins;
CREATE POLICY "Platform admins view self"
  ON public.platform_admins FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Seed platform owner if already registered in auth.users
INSERT INTO public.platform_admins (user_id, email)
SELECT id, email
FROM auth.users
WHERE lower(email) = 'imdeenathayalan@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

-- 2. Helper function to check platform superadmin status
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 3. Organization Limits & Subscription/Usage Controls
CREATE TABLE IF NOT EXISTS public.organization_limits (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_name TEXT NOT NULL DEFAULT 'standard',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'suspended')),
  max_users INTEGER NOT NULL DEFAULT 15 CHECK (max_users > 0),
  max_vehicles INTEGER NOT NULL DEFAULT 25 CHECK (max_vehicles > 0),
  max_monthly_trips INTEGER NOT NULL DEFAULT 1000 CHECK (max_monthly_trips > 0),
  notes TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.organization_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View own org limits or superadmin" ON public.organization_limits;
CREATE POLICY "View own org limits or superadmin"
  ON public.organization_limits FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_org_member(organization_id));

-- Backfill limits for existing organizations
INSERT INTO public.organization_limits (organization_id)
SELECT id FROM public.organizations
ON CONFLICT (organization_id) DO NOTHING;

-- 4. Pending Owner Invitations (when Superadmin provisions a company before owner signs up)
CREATE TABLE IF NOT EXISTS public.pending_owner_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  invited_by UUID REFERENCES auth.users(id),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email)
);

ALTER TABLE public.pending_owner_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admin manage invitations" ON public.pending_owner_invitations;
CREATE POLICY "Platform admin manage invitations"
  ON public.pending_owner_invitations FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 5. Enforce Organization Limits in Postgres Triggers
CREATE OR REPLACE FUNCTION public.enforce_org_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limits public.organization_limits%ROWTYPE;
  v_count BIGINT;
  v_month_start DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
BEGIN
  SELECT * INTO v_limits
  FROM public.organization_limits
  WHERE organization_id = NEW.organization_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_limits.status = 'suspended' THEN
    RAISE EXCEPTION 'Organization is suspended. Contact platform administrator.';
  END IF;

  IF TG_TABLE_NAME = 'organization_members' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.organization_members
    WHERE organization_id = NEW.organization_id AND status = 'active';
    IF v_count >= v_limits.max_users THEN
      RAISE EXCEPTION 'User limit (%) reached for this organization.', v_limits.max_users;
    END IF;
  ELSIF TG_TABLE_NAME = 'vehicles' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.vehicles
    WHERE organization_id = NEW.organization_id AND is_active = TRUE;
    IF v_count >= v_limits.max_vehicles THEN
      RAISE EXCEPTION 'Vehicle limit (%) reached for this organization.', v_limits.max_vehicles;
    END IF;
  ELSIF TG_TABLE_NAME = 'trips' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.trips
    WHERE organization_id = NEW.organization_id AND trip_date >= v_month_start;
    IF v_count >= v_limits.max_monthly_trips THEN
      RAISE EXCEPTION 'Monthly trip limit (%) reached for this organization.', v_limits.max_monthly_trips;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_user_limit ON public.organization_members;
CREATE TRIGGER trg_enforce_user_limit
  BEFORE INSERT ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

DROP TRIGGER IF EXISTS trg_enforce_vehicle_limit ON public.vehicles;
CREATE TRIGGER trg_enforce_vehicle_limit
  BEFORE INSERT ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

DROP TRIGGER IF EXISTS trg_enforce_trip_limit ON public.trips;
CREATE TRIGGER trg_enforce_trip_limit
  BEFORE INSERT ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_limits();

-- 6. Superadmin RPC: Create Company + Isolated Owner Account
CREATE OR REPLACE FUNCTION public.superadmin_create_company(
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_branch_name TEXT DEFAULT 'Head Office',
  p_branch_code TEXT DEFAULT 'HO',
  p_owner_email TEXT DEFAULT NULL,
  p_plan_name TEXT DEFAULT 'standard',
  p_max_users INTEGER DEFAULT 15,
  p_max_vehicles INTEGER DEFAULT 25,
  p_max_monthly_trips INTEGER DEFAULT 1000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_org_id UUID;
  v_branch_id UUID;
  v_owner_role_id UUID;
  v_owner_uid UUID;
  v_clean_email TEXT := lower(trim(COALESCE(p_owner_email, '')));
  v_status TEXT := 'invited';
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF v_clean_email = '' THEN
    RAISE EXCEPTION 'Owner email is required';
  END IF;

  INSERT INTO public.organizations (name, legal_name, gstin)
  VALUES (trim(p_name), NULLIF(trim(COALESCE(p_legal_name, '')), ''), NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''))
  RETURNING id INTO v_org_id;

  INSERT INTO public.branches (organization_id, code, name, is_head_office)
  VALUES (v_org_id, upper(trim(COALESCE(p_branch_code, 'HO'))), trim(COALESCE(p_branch_name, 'Head Office')), TRUE)
  RETURNING id INTO v_branch_id;

  INSERT INTO public.organization_limits (
    organization_id, plan_name, status, max_users, max_vehicles, max_monthly_trips, updated_by
  )
  VALUES (
    v_org_id,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    'active',
    GREATEST(1, COALESCE(p_max_users, 15)),
    GREATEST(1, COALESCE(p_max_vehicles, 25)),
    GREATEST(1, COALESCE(p_max_monthly_trips, 1000)),
    v_uid
  );

  -- Default units
  INSERT INTO public.units (organization_id, code, name) VALUES
    (v_org_id, 'MT', 'Metric Ton'),
    (v_org_id, 'TON', 'Ton'),
    (v_org_id, 'CFT', 'Cubic Feet'),
    (v_org_id, 'LOAD', 'Tipper Load'),
    (v_org_id, 'TRIP', 'Trip')
  ON CONFLICT DO NOTHING;

  -- Default roles
  INSERT INTO public.roles (organization_id, slug, name, is_system)
  VALUES (v_org_id, 'owner', 'Owner / Super Admin', TRUE)
  RETURNING id INTO v_owner_role_id;

  INSERT INTO public.roles (organization_id, slug, name, is_system) VALUES
    (v_org_id, 'dispatcher', 'Dispatcher', TRUE),
    (v_org_id, 'accountant', 'Accountant', TRUE),
    (v_org_id, 'fleet_manager', 'Fleet Manager', TRUE),
    (v_org_id, 'hr_manager', 'HR Manager', TRUE),
    (v_org_id, 'driver', 'Driver', TRUE);

  -- Grant all permissions to Owner role
  INSERT INTO public.role_permissions (role_id, permission_key)
  SELECT v_owner_role_id, key FROM public.permissions
  ON CONFLICT DO NOTHING;

  -- Link existing auth user if already registered, else queue pending invitation
  SELECT id INTO v_owner_uid
  FROM auth.users
  WHERE lower(email) = v_clean_email
  LIMIT 1;

  IF v_owner_uid IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_owner_uid, v_clean_email, v_clean_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_org_id, v_branch_id, v_owner_uid, v_owner_role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO UPDATE
      SET role_id = v_owner_role_id, status = 'active';
    v_status := 'active';
  ELSE
    INSERT INTO public.pending_owner_invitations (
      organization_id, email, role_id, branch_id, invited_by
    )
    VALUES (v_org_id, v_clean_email, v_owner_role_id, v_branch_id, v_uid)
    ON CONFLICT (organization_id, email) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'branch_id', v_branch_id,
    'owner_email', v_clean_email,
    'owner_status', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_create_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_create_company(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 7. Claim pending owner invitation when user logs in / signs up
CREATE OR REPLACE FUNCTION public.claim_pending_company_invitation()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_inv RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email IS NULL THEN
    RETURN FALSE;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.pending_owner_invitations
    WHERE lower(email) = v_email AND claimed_at IS NULL
  LOOP
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, v_email, v_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_inv.organization_id, v_inv.branch_id, v_uid, v_inv.role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;

    UPDATE public.pending_owner_invitations
    SET claimed_at = now()
    WHERE id = v_inv.id;

    v_claimed := TRUE;
  END LOOP;

  RETURN v_claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_company_invitation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_pending_company_invitation() TO authenticated;

-- 8. Superadmin RPC: List All Companies + Usage vs Limits
CREATE OR REPLACE FUNCTION public.superadmin_list_companies()
RETURNS TABLE (
  organization_id UUID,
  name TEXT,
  legal_name TEXT,
  gstin TEXT,
  plan_name TEXT,
  status TEXT,
  max_users INTEGER,
  max_vehicles INTEGER,
  max_monthly_trips INTEGER,
  users_count BIGINT,
  vehicles_count BIGINT,
  monthly_trips_count BIGINT,
  invoices_count BIGINT,
  owner_email TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_month_start DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.name,
    o.legal_name,
    o.gstin,
    COALESCE(ol.plan_name, 'standard'),
    COALESCE(ol.status, 'active'),
    COALESCE(ol.max_users, 15),
    COALESCE(ol.max_vehicles, 25),
    COALESCE(ol.max_monthly_trips, 1000),
    (SELECT COUNT(*) FROM public.organization_members om WHERE om.organization_id = o.id AND om.status = 'active'),
    (SELECT COUNT(*) FROM public.vehicles v WHERE v.organization_id = o.id AND v.is_active = TRUE),
    (SELECT COUNT(*) FROM public.trips t WHERE t.organization_id = o.id AND t.trip_date >= v_month_start),
    (SELECT COUNT(*) FROM public.sales_invoices si WHERE si.organization_id = o.id),
    COALESCE(
      (
        SELECT p.email
        FROM public.organization_members om
        JOIN public.roles r ON r.id = om.role_id AND r.slug = 'owner'
        JOIN public.profiles p ON p.id = om.user_id
        WHERE om.organization_id = o.id
        LIMIT 1
      ),
      (
        SELECT poi.email
        FROM public.pending_owner_invitations poi
        WHERE poi.organization_id = o.id AND poi.claimed_at IS NULL
        LIMIT 1
      )
    ),
    o.created_at
  FROM public.organizations o
  LEFT JOIN public.organization_limits ol ON ol.organization_id = o.id
  ORDER BY o.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_list_companies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_list_companies() TO authenticated;

-- 9. Superadmin RPC: Update Company Limits & Status
CREATE OR REPLACE FUNCTION public.superadmin_update_company_limits(
  p_org_id UUID,
  p_status TEXT,
  p_plan_name TEXT,
  p_max_users INTEGER,
  p_max_vehicles INTEGER,
  p_max_monthly_trips INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF p_status NOT IN ('active', 'trial', 'suspended') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  INSERT INTO public.organization_limits (
    organization_id, status, plan_name, max_users, max_vehicles, max_monthly_trips, updated_by, updated_at
  )
  VALUES (
    p_org_id,
    p_status,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    GREATEST(1, p_max_users),
    GREATEST(1, p_max_vehicles),
    GREATEST(1, p_max_monthly_trips),
    (SELECT auth.uid()),
    now()
  )
  ON CONFLICT (organization_id) DO UPDATE SET
    status = EXCLUDED.status,
    plan_name = EXCLUDED.plan_name,
    max_users = EXCLUDED.max_users,
    max_vehicles = EXCLUDED.max_vehicles,
    max_monthly_trips = EXCLUDED.max_monthly_trips,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_update_company_limits(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_update_company_limits(UUID, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 10. Superadmin RPC: List All Platform Users
CREATE OR REPLACE FUNCTION public.superadmin_list_all_users()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  organization_id UUID,
  organization_name TEXT,
  role_name TEXT,
  member_status TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::TEXT,
    COALESCE(p.full_name, u.email)::TEXT,
    om.organization_id,
    o.name,
    r.name,
    om.status,
    u.created_at
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.organization_members om ON om.user_id = u.id
  LEFT JOIN public.organizations o ON o.id = om.organization_id
  LEFT JOIN public.roles r ON r.id = om.role_id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_list_all_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_list_all_users() TO authenticated;

NOTIFY pgrst, 'reload schema';

-- === MIGRATION 008 ===

-- Migration 008: Superadmin Allowlist (2 emails) + Full Company & User CRUD
-- Rollback: supabase/rollbacks/20261226000008_superadmin_crud_and_allowlist.rollback.sql

-- 1. Restrict platform_admins strictly to inaivosoftwares@gmail.com and imdeenathayalan@gmail.com
DELETE FROM public.platform_admins
WHERE lower(email) NOT IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com');

INSERT INTO public.platform_admins (user_id, email)
SELECT id, email
FROM auth.users
WHERE lower(email) IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com')
ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    JOIN auth.users u ON u.id = pa.user_id
    WHERE pa.user_id = (SELECT auth.uid())
      AND lower(u.email) IN ('inaivosoftwares@gmail.com', 'imdeenathayalan@gmail.com')
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 2. Full Update Company (Details + Limits + Access Status)
CREATE OR REPLACE FUNCTION public.superadmin_update_company(
  p_org_id UUID,
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'active',
  p_plan_name TEXT DEFAULT 'standard',
  p_max_users INTEGER DEFAULT 15,
  p_max_vehicles INTEGER DEFAULT 25,
  p_max_monthly_trips INTEGER DEFAULT 1000
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF p_status NOT IN ('active', 'trial', 'suspended') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  UPDATE public.organizations
  SET
    name = trim(p_name),
    legal_name = NULLIF(trim(COALESCE(p_legal_name, '')), ''),
    gstin = NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''),
    updated_at = now()
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  INSERT INTO public.organization_limits (
    organization_id, status, plan_name, max_users, max_vehicles, max_monthly_trips, updated_by, updated_at
  )
  VALUES (
    p_org_id,
    p_status,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    GREATEST(1, COALESCE(p_max_users, 15)),
    GREATEST(1, COALESCE(p_max_vehicles, 25)),
    GREATEST(1, COALESCE(p_max_monthly_trips, 1000)),
    (SELECT auth.uid()),
    now()
  )
  ON CONFLICT (organization_id) DO UPDATE SET
    status = EXCLUDED.status,
    plan_name = EXCLUDED.plan_name,
    max_users = EXCLUDED.max_users,
    max_vehicles = EXCLUDED.max_vehicles,
    max_monthly_trips = EXCLUDED.max_monthly_trips,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_update_company(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_update_company(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 3. Delete Company (Full isolated tenant removal)
CREATE OR REPLACE FUNCTION public.superadmin_delete_company(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  PERFORM set_config('app.bypass_invoice_lock', 'on', true);

  UPDATE public.profiles
  SET default_organization_id = NULL
  WHERE default_organization_id = p_org_id;

  DELETE FROM public.organizations
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_delete_company(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_delete_company(UUID) TO authenticated;

-- 4. Superadmin User Access Control (Activate / Suspend / Remove from Company)
CREATE OR REPLACE FUNCTION public.superadmin_set_member_status(
  p_org_id UUID,
  p_user_id UUID,
  p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  IF p_status = 'removed' THEN
    DELETE FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSIF p_status IN ('active', 'suspended') THEN
    UPDATE public.organization_members
    SET status = p_status, updated_at = now()
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSE
    RAISE EXCEPTION 'Invalid member status';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_set_member_status(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_set_member_status(UUID, UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- === MIGRATION 009 ===

-- Migration 009: Allow superadmin_delete_company to cascade-delete audit_logs safely
-- Rollback: supabase/rollbacks/20261226000009_fix_superadmin_delete_audit_cascade.rollback.sql

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.bypass_audit_lock', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified or deleted.';
END;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_delete_company(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin access required';
  END IF;

  PERFORM set_config('app.bypass_invoice_lock', 'on', true);
  PERFORM set_config('app.bypass_audit_lock', 'on', true);

  UPDATE public.profiles
  SET default_organization_id = NULL
  WHERE default_organization_id = p_org_id;

  DELETE FROM public.organizations
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_delete_company(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_delete_company(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- === MIGRATION 010 ===

-- Migration 010: Step 2 Security Hardening
-- 1. Platform admin MFA (AAL2) + table-only allowlist (no hardcoded emails) + platform_audit_logs
-- 2. Suspend/Archive instead of permanent company delete (preserves GST 72-month retention & audit immutability)
-- 3. Suspended/Archived orgs lose all read/write access via is_org_member & has_org_permission
-- 4. Self-escalation & last-owner protection triggers on organization_members & member_permissions
-- 5. Concurrent plan limit locking (FOR UPDATE) & expiring invitations
-- Rollback: supabase/rollbacks/20261226000010_step2_security_hardening.rollback.sql

-- 1. Platform Admins & Platform Audit Logs
ALTER TABLE public.platform_admins
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  action TEXT NOT NULL,
  target_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins view platform audit logs" ON public.platform_audit_logs;
CREATE POLICY "Platform admins view platform audit logs"
  ON public.platform_audit_logs FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP TRIGGER IF EXISTS trg_platform_audit_logs_immutable ON public.platform_audit_logs;
CREATE TRIGGER trg_platform_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.platform_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Restore strict append-only audit_logs (remove bypass)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified or deleted.';
END;
$$;

-- Platform admin status helper (used by UI to detect if MFA AAL2 step-up is needed)
CREATE OR REPLACE FUNCTION public.get_platform_admin_status()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM public.platform_admins pa
      WHERE pa.user_id = (SELECT auth.uid()) AND pa.is_active = TRUE
    ) THEN 'none'
    WHEN COALESCE(auth.jwt()->>'aal', 'aal1') = 'aal2' THEN 'admin'
    ELSE 'mfa_required'
  END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_admin_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_status() TO authenticated;

-- Strict is_platform_admin(): table-only + active + MFA (AAL2)
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
      AND pa.is_active = TRUE
  )
  AND COALESCE(auth.jwt()->>'aal', 'aal1') = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- 2. Archive columns on organizations & organization_limits
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS archive_reason TEXT;

ALTER TABLE public.organization_limits
  DROP CONSTRAINT IF EXISTS organization_limits_status_check;

ALTER TABLE public.organization_limits
  ADD CONSTRAINT organization_limits_status_check
  CHECK (status IN ('active', 'trial', 'suspended', 'archived'));

-- Drop permanent cascade delete RPC (GST 72-month retention & audit immutability)
DROP FUNCTION IF EXISTS public.superadmin_delete_company(UUID);

-- Replace with superadmin_archive_company
CREATE OR REPLACE FUNCTION public.superadmin_archive_company(
  p_org_id UUID,
  p_reason TEXT DEFAULT 'Archived by platform administrator'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  UPDATE public.organizations
  SET archived_at = now(),
      archived_by = v_uid,
      archive_reason = NULLIF(trim(COALESCE(p_reason, '')), ''),
      updated_at = now()
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  INSERT INTO public.organization_limits (organization_id, status, updated_by, updated_at)
  VALUES (p_org_id, 'archived', v_uid, now())
  ON CONFLICT (organization_id) DO UPDATE
    SET status = 'archived', updated_by = v_uid, updated_at = now();

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (v_uid, 'archive_company', p_org_id, jsonb_build_object('reason', p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_archive_company(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_archive_company(UUID, TEXT) TO authenticated;

-- Update superadmin_update_company to allow archived/suspended/active/trial & log to platform_audit_logs
CREATE OR REPLACE FUNCTION public.superadmin_update_company(
  p_org_id UUID,
  p_name TEXT,
  p_legal_name TEXT DEFAULT NULL,
  p_gstin TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'active',
  p_plan_name TEXT DEFAULT 'standard',
  p_max_users INTEGER DEFAULT 15,
  p_max_vehicles INTEGER DEFAULT 25,
  p_max_monthly_trips INTEGER DEFAULT 1000
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Company name is required';
  END IF;

  IF p_status NOT IN ('active', 'trial', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  UPDATE public.organizations
  SET
    name = trim(p_name),
    legal_name = NULLIF(trim(COALESCE(p_legal_name, '')), ''),
    gstin = NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''),
    archived_at = CASE WHEN p_status = 'archived' THEN COALESCE(archived_at, now()) ELSE NULL END,
    updated_at = now()
  WHERE id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company not found';
  END IF;

  INSERT INTO public.organization_limits (
    organization_id, status, plan_name, max_users, max_vehicles, max_monthly_trips, updated_by, updated_at
  )
  VALUES (
    p_org_id,
    p_status,
    COALESCE(NULLIF(trim(p_plan_name), ''), 'standard'),
    GREATEST(1, COALESCE(p_max_users, 15)),
    GREATEST(1, COALESCE(p_max_vehicles, 25)),
    GREATEST(1, COALESCE(p_max_monthly_trips, 1000)),
    v_uid,
    now()
  )
  ON CONFLICT (organization_id) DO UPDATE SET
    status = EXCLUDED.status,
    plan_name = EXCLUDED.plan_name,
    max_users = EXCLUDED.max_users,
    max_vehicles = EXCLUDED.max_vehicles,
    max_monthly_trips = EXCLUDED.max_monthly_trips,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (
    v_uid,
    'update_company',
    p_org_id,
    jsonb_build_object(
      'name', trim(p_name),
      'status', p_status,
      'plan_name', p_plan_name,
      'max_users', p_max_users,
      'max_vehicles', p_max_vehicles,
      'max_monthly_trips', p_max_monthly_trips
    )
  );
END;
$$;

-- Audit superadmin_create_company & superadmin_set_member_status
CREATE OR REPLACE FUNCTION public.superadmin_set_member_status(
  p_org_id UUID,
  p_user_id UUID,
  p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform superadmin with MFA (AAL2) required';
  END IF;

  IF p_status = 'removed' THEN
    DELETE FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSIF p_status IN ('active', 'suspended') THEN
    UPDATE public.organization_members
    SET status = p_status, updated_at = now()
    WHERE organization_id = p_org_id AND user_id = p_user_id;
  ELSE
    RAISE EXCEPTION 'Invalid member status';
  END IF;

  INSERT INTO public.platform_audit_logs (actor_user_id, action, target_organization_id, details)
  VALUES (v_uid, 'set_member_status', p_org_id, jsonb_build_object('target_user_id', p_user_id, 'status', p_status));
END;
$$;

-- 3. Suspended/Archived organizations lose ALL access immediately (reads + writes)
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
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id UUID, p_perm TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = (SELECT auth.uid())
      AND om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
      AND NOT EXISTS (
        SELECT 1 FROM public.member_permissions mp
        WHERE mp.member_id = om.id AND mp.permission_key = p_perm AND mp.effect = 'deny'
      )
      AND (
        EXISTS (
          SELECT 1 FROM public.role_permissions rp
          WHERE rp.role_id = om.role_id AND rp.permission_key = p_perm
        )
        OR EXISTS (
          SELECT 1 FROM public.member_permissions mp
          WHERE mp.member_id = om.id AND mp.permission_key = p_perm AND mp.effect = 'allow'
        )
      )
  );
$$;

-- Also update get_my_tenant_context to exclude suspended/archived organizations
CREATE OR REPLACE FUNCTION public.get_my_tenant_context()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  organization_id UUID,
  organization_name TEXT,
  currency_code TEXT,
  branch_id UUID,
  role_slug TEXT,
  role_name TEXT,
  permissions TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH me AS (
    SELECT (SELECT auth.uid()) AS uid
  ),
  mem AS (
    SELECT
      om.id AS member_id,
      om.user_id,
      om.organization_id,
      om.branch_id,
      o.name AS organization_name,
      o.currency_code,
      r.id AS role_id,
      r.slug AS role_slug,
      r.name AS role_name
    FROM public.organization_members om
    JOIN me ON me.uid = om.user_id
    JOIN public.organizations o ON o.id = om.organization_id
    JOIN public.roles r ON r.id = om.role_id
    LEFT JOIN public.organization_limits ol ON ol.organization_id = om.organization_id
    WHERE om.status = 'active'
      AND COALESCE(ol.status, 'active') NOT IN ('suspended', 'archived')
    LIMIT 1
  ),
  perms AS (
    SELECT COALESCE(array_agg(DISTINCT k), ARRAY[]::TEXT[]) AS keys
    FROM (
      SELECT rp.permission_key AS k
      FROM mem
      JOIN public.role_permissions rp ON rp.role_id = mem.role_id
      UNION
      SELECT mp.permission_key AS k
      FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.effect = 'allow'
    ) granted
    WHERE NOT EXISTS (
      SELECT 1 FROM mem
      JOIN public.member_permissions mp ON mp.member_id = mem.member_id
      WHERE mp.permission_key = granted.k AND mp.effect = 'deny'
    )
  )
  SELECT
    mem.user_id,
    COALESCE(p.email, '')::TEXT,
    COALESCE(p.full_name, p.email, 'User')::TEXT,
    mem.organization_id,
    mem.organization_name,
    mem.currency_code,
    mem.branch_id,
    mem.role_slug,
    mem.role_name,
    perms.keys
  FROM mem
  LEFT JOIN public.profiles p ON p.id = mem.user_id
  CROSS JOIN perms;
$$;

-- 4. Prevent self-escalation and last-owner removal on organization_members & member_permissions
CREATE OR REPLACE FUNCTION public.guard_organization_member_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_old_slug TEXT;
  v_new_slug TEXT;
  v_other_owners BIGINT;
BEGIN
  IF public.is_platform_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.user_id = v_uid AND (NEW.role_id <> OLD.role_id OR NEW.status <> OLD.status) THEN
      RAISE EXCEPTION 'Users cannot change their own role or membership status.';
    END IF;
  END IF;

  SELECT slug INTO v_old_slug FROM public.roles WHERE id = OLD.role_id;
  IF TG_OP = 'UPDATE' THEN
    SELECT slug INTO v_new_slug FROM public.roles WHERE id = NEW.role_id;
  END IF;

  IF v_old_slug = 'owner' AND OLD.status = 'active' AND (
    TG_OP = 'DELETE' OR NEW.status <> 'active' OR v_new_slug <> 'owner'
  ) THEN
    SELECT COUNT(*) INTO v_other_owners
    FROM public.organization_members om
    JOIN public.roles r ON r.id = om.role_id
    WHERE om.organization_id = OLD.organization_id
      AND om.id <> OLD.id
      AND om.status = 'active'
      AND r.slug = 'owner';

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'Organization must retain at least one active owner.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_org_members ON public.organization_members;
CREATE TRIGGER trg_guard_org_members
  BEFORE UPDATE OR DELETE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_organization_member_changes();

CREATE OR REPLACE FUNCTION public.guard_member_permissions_self()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_uid UUID;
BEGIN
  IF public.is_platform_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT user_id INTO v_target_uid
  FROM public.organization_members
  WHERE id = COALESCE(NEW.member_id, OLD.member_id);

  IF v_target_uid = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Users cannot modify their own permission overrides.';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_member_permissions ON public.member_permissions;
CREATE TRIGGER trg_guard_member_permissions
  BEFORE INSERT OR UPDATE OR DELETE ON public.member_permissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_permissions_self();

-- 5. Concurrent-safe plan limit enforcement (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_org_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limits public.organization_limits%ROWTYPE;
  v_count BIGINT;
  v_month_start DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
BEGIN
  SELECT * INTO v_limits
  FROM public.organization_limits
  WHERE organization_id = NEW.organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_limits.status IN ('suspended', 'archived') THEN
    RAISE EXCEPTION 'Organization is %. Contact platform administrator.', v_limits.status;
  END IF;

  IF TG_TABLE_NAME = 'organization_members' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.organization_members
    WHERE organization_id = NEW.organization_id AND status = 'active';
    IF v_count >= v_limits.max_users THEN
      RAISE EXCEPTION 'User limit (%) reached for this organization.', v_limits.max_users;
    END IF;
  ELSIF TG_TABLE_NAME = 'vehicles' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.vehicles
    WHERE organization_id = NEW.organization_id AND is_active = TRUE;
    IF v_count >= v_limits.max_vehicles THEN
      RAISE EXCEPTION 'Vehicle limit (%) reached for this organization.', v_limits.max_vehicles;
    END IF;
  ELSIF TG_TABLE_NAME = 'trips' THEN
    SELECT COUNT(*) INTO v_count
    FROM public.trips
    WHERE organization_id = NEW.organization_id AND trip_date >= v_month_start;
    IF v_count >= v_limits.max_monthly_trips THEN
      RAISE EXCEPTION 'Monthly trip limit (%) reached for this organization.', v_limits.max_monthly_trips;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Expiring invitations bound to verified email
ALTER TABLE public.pending_owner_invitations
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days');

CREATE OR REPLACE FUNCTION public.claim_pending_company_invitation()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_confirmed TIMESTAMPTZ;
  v_inv RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed
  FROM auth.users WHERE id = v_uid;

  IF v_email IS NULL OR v_confirmed IS NULL THEN
    RETURN FALSE;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.pending_owner_invitations
    WHERE lower(email) = v_email
      AND claimed_at IS NULL
      AND expires_at > now()
    FOR UPDATE
  LOOP
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, v_email, v_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_inv.organization_id, v_inv.branch_id, v_uid, v_inv.role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;

    UPDATE public.pending_owner_invitations
    SET claimed_at = now()
    WHERE id = v_inv.id;

    v_claimed := TRUE;
  END LOOP;

  RETURN v_claimed;
END;
$$;

NOTIFY pgrst, 'reload schema';

-- === MIGRATION 011 ===

-- Migration 011: Step 3 Connect Everything
-- 1. Company-level staff invitations (with expiry & optional employee link)
-- 2. Automatic Vehicle availability & Order status sync on Trip lifecycle changes
-- 3. Purchase Invoice creation & posting RPCs (with supplier payment allocation)
-- 4. Server-side rate override detection on Trip creation
-- Rollback: supabase/rollbacks/20261226000011_step3_connect_workflows.rollback.sql

-- 1. Staff Invitations
CREATE TABLE IF NOT EXISTS public.pending_staff_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  invited_by UUID NOT NULL REFERENCES auth.users(id),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email)
);

ALTER TABLE public.pending_staff_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view staff invitations" ON public.pending_staff_invitations;
CREATE POLICY "Admins view staff invitations"
  ON public.pending_staff_invitations FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'settings.manage'));

CREATE OR REPLACE FUNCTION public.invite_org_staff(
  p_org_id UUID,
  p_email TEXT,
  p_role_id UUID,
  p_branch_id UUID DEFAULT NULL,
  p_employee_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_clean_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_target_uid UUID;
  v_status TEXT := 'invited';
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'settings.manage') THEN
    RAISE EXCEPTION 'Forbidden: settings.manage permission required';
  END IF;

  IF v_clean_email = '' OR position('@' IN v_clean_email) = 0 THEN
    RAISE EXCEPTION 'Valid email address is required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.roles WHERE id = p_role_id AND organization_id = p_org_id) THEN
    RAISE EXCEPTION 'Invalid role for organization';
  END IF;

  SELECT id INTO v_target_uid FROM auth.users WHERE lower(email) = v_clean_email LIMIT 1;

  IF v_target_uid IS NOT NULL THEN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_target_uid, v_clean_email, v_clean_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (p_org_id, p_branch_id, v_target_uid, p_role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO UPDATE
      SET role_id = EXCLUDED.role_id, status = 'active', updated_at = now();

    IF p_employee_id IS NOT NULL THEN
      UPDATE public.employees
      SET user_id = v_target_uid, updated_at = now()
      WHERE id = p_employee_id AND organization_id = p_org_id;
    END IF;
    v_status := 'active';
  ELSE
    INSERT INTO public.pending_staff_invitations (
      organization_id, email, role_id, branch_id, employee_id, invited_by, expires_at
    )
    VALUES (
      p_org_id, v_clean_email, p_role_id, p_branch_id, p_employee_id, v_uid, now() + interval '7 days'
    )
    ON CONFLICT (organization_id, email) DO UPDATE
      SET role_id = EXCLUDED.role_id,
          branch_id = EXCLUDED.branch_id,
          employee_id = EXCLUDED.employee_id,
          invited_by = EXCLUDED.invited_by,
          expires_at = now() + interval '7 days',
          claimed_at = NULL;
  END IF;

  RETURN jsonb_build_object('email', v_clean_email, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.invite_org_staff(UUID, TEXT, UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_org_staff(UUID, TEXT, UUID, UUID, UUID) TO authenticated;

-- Extend claim_pending_company_invitation to also claim pending_staff_invitations
CREATE OR REPLACE FUNCTION public.claim_pending_company_invitation()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_email TEXT;
  v_confirmed TIMESTAMPTZ;
  v_inv RECORD;
  v_staff RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed
  FROM auth.users WHERE id = v_uid;

  IF v_email IS NULL OR v_confirmed IS NULL THEN
    RETURN FALSE;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.pending_owner_invitations
    WHERE lower(email) = v_email AND claimed_at IS NULL AND expires_at > now()
    FOR UPDATE
  LOOP
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, v_email, v_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_inv.organization_id, v_inv.branch_id, v_uid, v_inv.role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;

    UPDATE public.pending_owner_invitations SET claimed_at = now() WHERE id = v_inv.id;
    v_claimed := TRUE;
  END LOOP;

  FOR v_staff IN
    SELECT * FROM public.pending_staff_invitations
    WHERE lower(email) = v_email AND claimed_at IS NULL AND expires_at > now()
    FOR UPDATE
  LOOP
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (v_uid, v_email, v_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, branch_id, user_id, role_id, status)
    VALUES (v_staff.organization_id, v_staff.branch_id, v_uid, v_staff.role_id, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;

    IF v_staff.employee_id IS NOT NULL THEN
      UPDATE public.employees
      SET user_id = v_uid, updated_at = now()
      WHERE id = v_staff.employee_id AND organization_id = v_staff.organization_id AND user_id IS NULL;
    END IF;

    UPDATE public.pending_staff_invitations SET claimed_at = now() WHERE id = v_staff.id;
    v_claimed := TRUE;
  END LOOP;

  RETURN v_claimed;
END;
$$;

-- 2. Automatic Vehicle Availability & Order Status Sync on Trip Changes
CREATE OR REPLACE FUNCTION public.sync_vehicle_and_order_from_trip()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_veh_id UUID;
  v_ord_id UUID;
  v_active_trips BIGINT;
  v_total_non_cancelled BIGINT;
  v_delivered_count BIGINT;
BEGIN
  -- Sync vehicle availability for NEW.vehicle_id and OLD.vehicle_id
  FOR v_veh_id IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN NEW.vehicle_id ELSE NULL END,
      CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN OLD.vehicle_id ELSE NULL END
    ]) AS x WHERE x IS NOT NULL
  LOOP
    SELECT COUNT(*) INTO v_active_trips
    FROM public.trips
    WHERE vehicle_id = v_veh_id
      AND operational_status IN ('assigned', 'in_progress');

    UPDATE public.vehicles
    SET availability_status = CASE WHEN v_active_trips > 0 THEN 'on_trip' ELSE 'available' END,
        updated_at = now()
    WHERE id = v_veh_id
      AND availability_status IN ('available', 'on_trip');
  END LOOP;

  -- Sync order status for NEW.order_id and OLD.order_id
  FOR v_ord_id IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN NEW.order_id ELSE NULL END,
      CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN OLD.order_id ELSE NULL END
    ]) AS x WHERE x IS NOT NULL
  LOOP
    SELECT
      COUNT(*) FILTER (WHERE operational_status <> 'cancelled'),
      COUNT(*) FILTER (WHERE operational_status = 'delivered')
    INTO v_total_non_cancelled, v_delivered_count
    FROM public.trips
    WHERE order_id = v_ord_id;

    UPDATE public.orders
    SET status = CASE
      WHEN v_total_non_cancelled = 0 THEN 'open'
      WHEN v_delivered_count = v_total_non_cancelled THEN 'completed'
      ELSE 'in_progress'
    END,
    updated_at = now()
    WHERE id = v_ord_id AND status <> 'cancelled';
  END LOOP;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_vehicle_and_order ON public.trips;
CREATE TRIGGER trg_sync_vehicle_and_order
  AFTER INSERT OR UPDATE OF operational_status, vehicle_id, order_id OR DELETE ON public.trips
  FOR EACH ROW EXECUTE FUNCTION public.sync_vehicle_and_order_from_trip();

-- 3. Purchase Invoice Creation & Posting RPCs + Outgoing Payment Allocation
CREATE OR REPLACE FUNCTION public.create_purchase_invoice(
  p_org_id UUID,
  p_supplier_id UUID,
  p_invoice_date DATE,
  p_due_date DATE DEFAULT NULL,
  p_supplier_invoice_ref TEXT DEFAULT NULL,
  p_trip_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_inv_id UUID;
  v_inv_number TEXT;
  v_fy TEXT;
  v_subtotal NUMERIC(14,2) := 0;
  v_tax_total NUMERIC(14,2) := 0;
  v_trip RECORD;
  v_line_sub NUMERIC(14,2);
  v_line_tax NUMERIC(14,2);
  v_tax_rate NUMERIC(5,2);
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.invoices.create') THEN
    RAISE EXCEPTION 'Forbidden: accounts.invoices.create permission required';
  END IF;

  IF array_length(p_trip_ids, 1) IS NULL OR array_length(p_trip_ids, 1) = 0 THEN
    RAISE EXCEPTION 'At least one trip must be selected';
  END IF;

  v_fy := CASE
    WHEN EXTRACT(MONTH FROM p_invoice_date) >= 4
      THEN (EXTRACT(YEAR FROM p_invoice_date)::INT % 100)::TEXT || ((EXTRACT(YEAR FROM p_invoice_date)::INT + 1) % 100)::TEXT
    ELSE ((EXTRACT(YEAR FROM p_invoice_date)::INT - 1) % 100)::TEXT || (EXTRACT(YEAR FROM p_invoice_date)::INT % 100)::TEXT
  END;

  v_inv_number := 'PINV-' || v_fy || '-' || LPAD(
    (COALESCE((SELECT COUNT(*) FROM public.purchase_invoices WHERE organization_id = p_org_id AND financial_year = v_fy), 0) + 1)::TEXT,
    4, '0'
  );

  INSERT INTO public.purchase_invoices (
    organization_id, invoice_number, supplier_invoice_ref, financial_year, supplier_id,
    invoice_date, due_date, currency_code, subtotal, tax_amount, total_amount,
    paid_amount, balance_amount, document_status, payment_status, notes, created_by
  )
  VALUES (
    p_org_id, v_inv_number, NULLIF(trim(COALESCE(p_supplier_invoice_ref, '')), ''), v_fy, p_supplier_id,
    p_invoice_date, p_due_date, 'INR', 0, 0, 0, 0, 0, 'draft', 'unpaid', p_notes, v_uid
  )
  RETURNING id INTO v_inv_id;

  FOR v_trip IN
    SELECT t.*, m.name AS material_name, m.hsn_code, m.default_tax_rate
    FROM public.trips t
    JOIN public.materials m ON m.id = t.material_id
    WHERE t.organization_id = p_org_id
      AND t.id = ANY(p_trip_ids)
      AND t.supplier_id = p_supplier_id
      AND t.operational_status <> 'cancelled'
      AND t.delivery_status = 'verified'
    FOR UPDATE OF t
  LOOP
    IF EXISTS (SELECT 1 FROM public.purchase_invoice_items pii WHERE pii.trip_id = v_trip.id) THEN
      RAISE EXCEPTION 'Trip % already has a purchase invoice item.', v_trip.trip_number;
    END IF;

    v_tax_rate := COALESCE(v_trip.default_tax_rate, 0);
    v_line_sub := ROUND(v_trip.quantity * v_trip.purchase_rate_snapshot, 2);
    v_line_tax := ROUND(v_line_sub * v_tax_rate / 100, 2);

    INSERT INTO public.purchase_invoice_items (
      organization_id, purchase_invoice_id, trip_id, material_id,
      description, hsn_code, quantity, rate, tax_rate, line_subtotal, line_tax, line_total
    )
    VALUES (
      p_org_id, v_inv_id, v_trip.id, v_trip.material_id,
      v_trip.material_name || ' (' || v_trip.trip_number || ')',
      v_trip.hsn_code, v_trip.quantity, v_trip.purchase_rate_snapshot, v_tax_rate,
      v_line_sub, v_line_tax, v_line_sub + v_line_tax
    );

    v_subtotal := v_subtotal + v_line_sub;
    v_tax_total := v_tax_total + v_line_tax;
  END LOOP;

  IF v_subtotal = 0 AND v_tax_total = 0 THEN
    RAISE EXCEPTION 'No eligible verified trips found for supplier.';
  END IF;

  UPDATE public.purchase_invoices
  SET subtotal = v_subtotal,
      tax_amount = v_tax_total,
      total_amount = v_subtotal + v_tax_total,
      balance_amount = v_subtotal + v_tax_total,
      updated_at = now()
  WHERE id = v_inv_id;

  RETURN v_inv_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_purchase_invoice(UUID, UUID, DATE, DATE, TEXT, UUID[], TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_purchase_invoice(UUID, UUID, DATE, DATE, TEXT, UUID[], TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.post_purchase_invoice(
  p_org_id UUID,
  p_invoice_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'accounts.invoices.post') THEN
    RAISE EXCEPTION 'Forbidden: accounts.invoices.post permission required';
  END IF;

  UPDATE public.purchase_invoices
  SET document_status = 'posted',
      posted_at = now(),
      posted_by = v_uid,
      updated_at = now()
  WHERE id = p_invoice_id
    AND organization_id = p_org_id
    AND document_status = 'draft';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft purchase invoice not found.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.post_purchase_invoice(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_purchase_invoice(UUID, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
