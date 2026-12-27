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
