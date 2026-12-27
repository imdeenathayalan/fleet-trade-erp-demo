-- Read-only Production Schema Verification
-- Run in Supabase SQL Editor after applying migrations 001–009.

-- 1. Check required RPC functions exist
SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'get_my_tenant_context',
    'get_dashboard_kpis',
    'create_consolidated_sales_invoice',
    'record_and_allocate_payment',
    'post_sales_invoice',
    'is_platform_admin',
    'superadmin_create_company',
    'superadmin_list_companies',
    'superadmin_update_company',
    'superadmin_delete_company',
    'superadmin_list_all_users',
    'superadmin_set_member_status',
    'claim_pending_company_invitation'
  )
ORDER BY routine_name;

-- 2. Check RLS is enabled on all public tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 3. Check configured platform superadmins
SELECT email, created_at
FROM public.platform_admins
ORDER BY email;
