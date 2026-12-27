# Inaivo Fleet & Trade ERP — Database & Migrations

This directory contains the production PostgreSQL schema, Row Level Security (RLS) policies, transactional RPCs, and rollback scripts for **Inaivo Fleet & Trade ERP**.

## Directory Structure

- `migrations/` — Forward-only SQL migrations in official Supabase `YYYYMMDDHHMMSS_description.sql` order. Never edit an already-applied migration; always add a new forward-only migration.
- `rollbacks/` — Manual emergency rollback scripts corresponding to migrations `005`–`009`.
- `COMBINED_SETUP.sql` — Single-file bootstrap containing `001`–`009` for initializing a brand-new Supabase project in one SQL Editor run.
- `verify_schema.sql` — Read-only verification query to confirm all tables, RLS policies, and RPC functions are active.
- `config.toml` — Supabase CLI configuration.

## Migration Order

| Order | File | Purpose |
|---|---|---|
| 001 | `20261226000001_identity_and_tenancy.sql` | Organizations, branches, profiles, roles, permissions, membership |
| 002 | `20261226000002_operations_and_fleet.sql` | Masters, rate cards, orders, trips, deliveries, vehicles, fuel, HR |
| 003 | `20261226000003_accounts_and_governance.sql` | Sales/purchase invoices, expenses, payments, advances, audit logs |
| 004 | `20261226000004_functions_and_storage.sql` | Bootstrap, document numbering, storage buckets & initial RPCs |
| 005 | `20261226000005_security_and_integrity_hardening.sql` | Composite tenant FKs, invoice/audit locks, atomic billing/payment RPCs |
| 006 | `20261226000006_speed_indexes_and_sql_kpis.sql` | `get_my_tenant_context`, `get_dashboard_kpis`, and performance indexes |
| 007 | `20261226000007_platform_superadmin_and_limits.sql` | `platform_admins`, `organization_limits`, usage triggers, owner provisioning |
| 008 | `20261226000008_superadmin_crud_and_allowlist.sql` | Superadmin email allowlist + full company/user CRUD RPCs |
| 009 | `20261226000009_fix_superadmin_delete_audit_cascade.sql` | Safe cascade delete for `superadmin_delete_company` |

## Production Operations Checklist

1. **Verify Schema**: Run `verify_schema.sql` in the Supabase SQL Editor after applying migrations.
2. **Reload Schema Cache**: Every migration ends with `NOTIFY pgrst, 'reload schema';`.
3. **Backups**: Enable Supabase **Point-in-Time Recovery (PITR)** on production and test a restore to staging before go-live.
