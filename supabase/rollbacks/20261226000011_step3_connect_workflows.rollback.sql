-- Rollback for Migration 011
DROP FUNCTION IF EXISTS public.post_purchase_invoice(UUID, UUID);
DROP FUNCTION IF EXISTS public.create_purchase_invoice(UUID, UUID, DATE, DATE, TEXT, UUID[], TEXT);
DROP TRIGGER IF EXISTS trg_sync_vehicle_and_order ON public.trips;
DROP FUNCTION IF EXISTS public.sync_vehicle_and_order_from_trip();
DROP FUNCTION IF EXISTS public.invite_org_staff(UUID, TEXT, UUID, UUID, UUID);
DROP TABLE IF EXISTS public.pending_staff_invitations;
