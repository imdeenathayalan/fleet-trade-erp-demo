# Architecture Specification — Inaivo Fleet & Trade ERP

## 1. Core Product Principle
**Trip-centric operations + document-centric finance.**
> Enter information once. Reuse it everywhere. Never create disconnected duplicate records.

## 2. Technology Stack
- **Frontend**: Next.js (App Router), React, TypeScript (`strict: true`), Tailwind CSS, Radix UI primitives, Lucide React, Motion for React (`motion/react`), React Hook Form, Zod, TanStack Table.
- **Backend & Database**: Supabase (PostgreSQL, Auth, Storage, Row Level Security, PostgreSQL RPC functions for atomic multi-record transactions, SQL migrations in `supabase/migrations/`).
- **Testing**: Vitest, React Testing Library, Playwright, `@axe-core/playwright` (accessibility), database/RLS isolation tests.

## 3. Architectural Layers
1. **Environment & Configuration (`src/lib/env.ts`)**:
   - Validates `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` via Zod at startup.
   - Optional `SUPABASE_SECRET_KEY` is strictly server-only (never `NEXT_PUBLIC_`, never logged or serialized).
2. **Supabase Clients (`src/lib/supabase/`)**:
   - `client.ts`: Browser client (`createBrowserClient`) using publishable key.
   - `server.ts`: Server Component / Server Action client (`createServerClient` with Next.js `cookies()`).
   - `middleware.ts`: Session refresh, protected route enforcement, and security headers.
3. **Centralized Data Access Layer (`src/lib/dal/`)**:
   - All database reads/writes go through typed DAL modules (`auth.ts`, `dashboard.ts`, `operations.ts`, `fleet.ts`, `people.ts`, `accounts.ts`, `settings.ts`, `reports.ts`).
   - Every DAL function verifies authenticated user session, active organization membership, and required granular permission before executing queries.
   - Never trusts client-provided `organization_id` without verifying membership in `organization_members`.
4. **Validation & Business Logic (`src/lib/validators/` & `src/lib/domain/`)**:
   - Zod schemas for all forms and server actions.
   - Authoritative monetary calculations (`NUMERIC` / fixed-decimal math) performed server-side and in PostgreSQL functions.
5. **Presentation Layer (`src/app/` & `src/components/`)**:
   - Server Components by default for data fetching and initial render.
   - Client Components (`'use client'`) only for interactive forms, tables, dialogs, and Motion animations.
   - Six primary navigation sections: **Dashboard**, **Operations**, **Fleet**, **People**, **Accounts**, **Settings & Reports**.
   - Simplified mobile-first **Driver Portal** (`/driver`) when the active role is Driver.

## 4. Multi-Tenant SaaS Design
- Every tenant-owned table includes `organization_id` (and `branch_id` where branch-scoped).
- RLS policies enforce `public.is_org_member(organization_id)` and `public.has_org_permission(organization_id, permission_key)`.
- Independent document numbering per `(organization_id, document_type, financial_year)` via `document_sequences`.

## 5. Security & Auditability
- Deny-by-default RLS on all tenant tables.
- Private Supabase Storage buckets (`delivery-documents`, `expense-receipts`, `vehicle-documents`, `employee-documents`) with MIME/size validation and short-lived signed URLs.
- Immutable `audit_logs` table capturing actor, action, entity, before/after JSONB snapshots, and timestamp.
- Idempotency keys on payment and expense submissions to prevent duplicate records.
