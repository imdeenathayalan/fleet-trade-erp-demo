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
