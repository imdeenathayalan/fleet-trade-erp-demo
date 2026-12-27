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

