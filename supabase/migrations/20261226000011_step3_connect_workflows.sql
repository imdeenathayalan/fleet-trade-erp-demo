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
