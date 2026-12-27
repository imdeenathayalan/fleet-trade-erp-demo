-- Rollback for Migration 008
DROP FUNCTION IF EXISTS public.superadmin_set_member_status(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.superadmin_delete_company(UUID);
DROP FUNCTION IF EXISTS public.superadmin_update_company(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER);
