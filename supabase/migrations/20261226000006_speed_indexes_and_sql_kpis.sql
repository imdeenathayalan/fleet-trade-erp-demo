-- Migration 006: Phase 3 Speed — Single-RPC Tenant Context, SQL Dashboard KPIs, and Indexes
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
