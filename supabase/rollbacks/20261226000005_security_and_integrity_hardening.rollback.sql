-- Rollback for Migration 005: Security & Data Integrity Hardening
DROP FUNCTION IF EXISTS public.record_and_allocate_payment(UUID, TEXT, TEXT, UUID, UUID, DATE, TEXT, TEXT, NUMERIC, BOOLEAN, TEXT, JSONB);
DROP TRIGGER IF EXISTS trg_payment_allocations_no_delete ON public.payment_allocations;
DROP TRIGGER IF EXISTS trg_payments_no_delete ON public.payments;
DROP FUNCTION IF EXISTS public.prevent_payment_delete();
DROP FUNCTION IF EXISTS public.create_consolidated_sales_invoice(UUID, UUID, DATE, DATE, UUID[], TEXT);
DROP FUNCTION IF EXISTS public.post_sales_invoice(UUID, UUID);
DROP TRIGGER IF EXISTS trg_purchase_invoice_items_lock ON public.purchase_invoice_items;
DROP TRIGGER IF EXISTS trg_sales_invoice_items_lock ON public.sales_invoice_items;
DROP FUNCTION IF EXISTS public.prevent_posted_invoice_item_mutation();
DROP TRIGGER IF EXISTS trg_purchase_invoice_immutability ON public.purchase_invoices;
DROP FUNCTION IF EXISTS public.create_approval_request(UUID, TEXT, TEXT, UUID, JSONB);
DROP TRIGGER IF EXISTS trg_delivery_insert_defaults ON public.deliveries;
DROP FUNCTION IF EXISTS public.enforce_delivery_insert_defaults();
DROP TRIGGER IF EXISTS trg_expense_bill_insert_defaults ON public.expense_bills;
DROP FUNCTION IF EXISTS public.enforce_expense_bill_insert_defaults();
DROP FUNCTION IF EXISTS public.driver_start_trip(UUID);
NOTIFY pgrst, 'reload schema';
