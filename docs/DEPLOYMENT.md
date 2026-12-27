# Deployment, Migrations & Operations Guide

## 1. Environment Variables
Configure in `.env.local` (development) or your hosting provider (Vercel/production):
- `NEXT_PUBLIC_SUPABASE_URL` — Project URL (`https://<project-ref>.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Publishable key (`sb_publishable_...`)
- `SUPABASE_SECRET_KEY` — Optional, server-only; never expose with `NEXT_PUBLIC_`

## 2. Database Migrations (Supabase GitHub Integration or CLI)
Migrations live in `supabase/migrations/` in chronological order:
1. `20261226000001_identity_and_tenancy.sql`
2. `20261226000002_operations_and_fleet.sql`
3. `20261226000003_accounts_and_governance.sql`
4. `20261226000004_functions_and_storage.sql`

With Supabase GitHub integration enabled on `main`, pushing these migrations syncs them to your linked Supabase project. Alternatively, run `npx supabase db push` after linking (`npx supabase link --project-ref <ref>`).

## 3. Backup, Recovery & Monitoring
- Enable Point-in-Time Recovery (PITR) and daily automated backups in Supabase Project Settings → Database → Backups.
- Monitor `/api/health` for application and environment readiness.
- Review `audit_logs` for financial postings, invoice reversals, rate overrides, and attendance corrections.
