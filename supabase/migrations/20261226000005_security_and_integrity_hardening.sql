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
      v_trip.material_name || ' — Trip ' || v_trip.trip_number,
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
