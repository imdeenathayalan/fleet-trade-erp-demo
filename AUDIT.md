# Inaivo Fleet & Trade ERP — Step 1 Baseline Audit

**Date:** 2026-12-26  
**Scope:** Read-only baseline audit (no application code or migration edits).

---

## 1. Real Stack & Baseline Command Results

| Check | Command | Exit | Result |
|---|---|---|---|
| Stack | `package.json`, `vite.config.ts` | — | React 19 + Vite 7 + React Router 7 + TypeScript 5.8 + Tailwind CSS v4 + Supabase (`@supabase/supabase-js` 2.49.4) + Motion + Zod 4 |
| Lint | `node ./node_modules/eslint/bin/eslint.js src` | `2` | **BROKEN**: `Cannot find package 'typescript-eslint' imported from eslint.config.mjs` |
| Typecheck | `node ./node_modules/typescript/bin/tsc --noEmit` | `0` | Passed (`0` errors) |
| Unit tests | `node ./node_modules/vitest/vitest.mjs run` | `0` | `5` files, `20` tests passed |
| Build | `node ./node_modules/vite/bin/vite.js build` | `0` | Built in `4.73s` (`dist/assets/index-*.js` 851.55 kB) |
| Prod Audit | `npm audit --omit=dev` | `0` | `0` vulnerabilities |
| Full Audit | `npm audit` | `1` | `5` devDependency vulnerabilities (`1` moderate, `2` high, `2` critical in `vitest`/`@vitest/mocker`/`tinypool`/`jsdom`/`parse5`) |
| E2E / A11y | `node ./node_modules/@playwright/test/cli.js test` | `0` | `6` passed in `6.9s` (`chromium` + `mobile-chrome`, unauthenticated `/login`, `/signup`, `/dashboard` redirect + axe) |

---

## 2. Testing Coverage Split

- **Tested by automated tests:**
  - Vitest unit tests (`20` tests): security Phase 1 helpers, permissions/finance helpers, WhatsApp normalization/URL formatting, env normalization, motion/UI components.
  - Playwright (`6` tests across Desktop Chrome & Mobile Chrome): `/login` + axe a11y, `/signup` with `reducedMotion: "reduce"`, `/dashboard` unauthenticated redirect to `/login`.
- **Tested in live browser (`/browser`):**
  - **Blocked / Not run:** `chrome_devtools` MCP failed with `Could not connect to Chrome... Could not find DevToolsActivePort`. Additionally, no local Supabase CLI/Docker instance is installed and `.env.local` points to the remote Supabase project (`ugrvfpprhybhzvpouqqx`), so no seeded fake multi-role accounts exist for safe authenticated browser testing.
- **Not tested:**
  - Live authenticated browser walkthroughs for Owner, Dispatcher, Accountant, Fleet Manager, HR Manager, Driver, and Platform Superadmin.
  - Real PostgreSQL RLS/concurrency tests against a local Supabase instance.

---

## 3. Inventory Verification Status

| Feature / Area | Status | Notes |
|---|---|---|
| Auth (`/login`, `/signup`, `/forgot-password`, `/reset-password`) | **Partial** | Works in UI; missing CAPTCHA, rate limiting, and `vercel.json` CSP header. |
| Platform Superadmin (`/superadmin`) | **Partial** | UI + CRUD RPCs exist, but hardcoded emails in code/SQL, no MFA (AAL2) enforcement, permanent cascade delete violates GST retention. |
| Dashboard (`/dashboard`) | **Partial** | `get_dashboard_kpis` RPC + fallback exist; KPIs need live verification against seeded data. |
| Operations & New Trip (`/operations`, `/operations/orders`) | **Partial** | Overlapping New Trip modal & TripsBoard exist; editing total amount causes float division drift and doesn't auto-flag rate override; `orders.status` and `vehicles.availability_status` don't auto-sync with trip lifecycle; `order_items` / `trip_items` / `delivery_documents` have no UI. |
| Fleet (`/fleet`) | **Partial** | Add vehicle, fuel, maintenance work; edit/deactivate vehicle, `odometer_entries`, `vehicle_expenses`, and document uploads have no UI. |
| People & HR (`/people`) | **Partial** | Add employee (auto code) & set salary exist; edit/deactivate employee, attendance correction, leave approval UI, payroll runs, and `employee_documents` uploads have no UI. |
| Accounts (`/accounts`, `/accounts/expenses`, `/accounts/payments`) | **Partial** | Consolidated sales invoice, post invoice, WhatsApp share + print, expenses, payments/advances exist; creating Purchase Invoices, Credit/Debit Notes, invoice reversals, later advance allocation, CGST/SGST vs IGST split, and `expense_bill_items` have no UI. |
| Driver Workspace (`/driver`) | **Works (code)** | Attendance check-in, leave request, start trip, submit delivery, submit expense, my records exist; delivery proof / receipt file upload not wired. |
| Settings & Reports (`/settings/*`) | **Partial** | Organization GST profile, Masters, Users role/driver link, TOTP MFA, CSV exports exist; company-level staff invites, party ledger, ageing, trip profit report, audit log viewer, and notifications viewer have no UI. |

---

## 4. Route → Action → RPC / Table → RLS → Role Map

| Route | Key UI Actions | RPC / Table | RLS / Auth Enforcement | Intended Roles |
|---|---|---|---|---|
| `/superadmin` | Create/Edit/Delete company, Edit limits, Suspend/Remove user | `superadmin_create_company`, `superadmin_update_company`, `superadmin_delete_company`, `superadmin_set_member_status`, `superadmin_list_*` | `is_platform_admin()` (`SECURITY DEFINER`) | Platform Superadmin only |
| `/dashboard` | View KPIs, alerts, setup checklist | `get_dashboard_kpis`, `trips`, `maintenance_records`, `vehicle_documents`, `audit_logs` | Org member RLS + `has_org_permission` for accounts | All non-driver staff |
| `/operations` | New Trip modal, Verify/Cancel trip | `trips`, `deliveries`, `rate_cards`, `create_approval_request` | Org member + `operations.*` RLS | Owner, Dispatcher |
| `/operations/orders` | Create order | `orders` | Org member + `operations.orders.*` RLS | Owner, Dispatcher |
| `/fleet` | Add vehicle, Log fuel, Log maintenance | `vehicles`, `fuel_entries`, `maintenance_records`, `vehicle_documents` | Org member + `fleet.*` RLS | Owner, Fleet Manager |
| `/people` | Add employee, Set salary | `employees`, `attendance_records`, `leave_requests`, `salary_records` | Org member + `hr.*` / `hr.salary.view` RLS | Owner, HR Manager |
| `/accounts` | Create consolidated sales invoice, Post, WhatsApp share | `create_consolidated_sales_invoice`, `post_sales_invoice`, `sales_invoices`, `purchase_invoices` | Org member + `accounts.invoices.*` RLS | Owner, Accountant |
| `/accounts/expenses` | Submit expense, Approve/Reject | `expense_bills` | `submitted_by = auth.uid()`, `accounts.expenses.*` | All staff (submit), Accountant/Owner (approve) |
| `/accounts/payments` | Record receipt/payment/advance | `record_and_allocate_payment`, `payments`, `advances` | `accounts.payments.*` RPC/RLS | Owner, Accountant |
| `/driver` | Check-in attendance, Request leave, Start trip, Deliver | `attendance_records`, `leave_requests`, `driver_start_trip`, `deliveries`, `expense_bills` | Self-scoped RLS (`user_id = auth.uid()`, `driver_id`) | Driver |
| `/settings/*` | Org profile, Masters, Users/Driver link, TOTP MFA, CSV export | `organizations`, `materials`, `customers`, `suppliers`, `quarries`, `rate_cards`, `organization_members`, `employees`, `auth.mfa` | `settings.manage`, `hr.salary.view` | Owner, Admin |

**Database tables with no UI:** `credit_notes`, `debit_notes`, `delivery_documents`, `employee_documents`, `expense_bill_items`, `notification_records`, `odometer_entries`, `order_items`, `payroll_records`, `trip_items`, `vehicle_expenses`.

---

## 5. Ranked Bugs & Security Findings

### Critical
1. **Hardcoded personal superadmin emails + no MFA (AAL2) check**  
   - *Where:* `src/context/auth-context.tsx:46-49`, `supabase/migrations/20261226000008_superadmin_crud_and_allowlist.sql:6-27`  
   - *Issue:* Hardcoded emails in client bundle and SQL; `is_platform_admin()` does not require `auth.jwt()->>'aal' = 'aal2'`, and `superadmin_*` actions do not write to an audit log.
2. **Permanent cascade delete of companies & GST/audit records**  
   - *Where:* `supabase/migrations/20261226000009_fix_superadmin_delete_audit_cascade.sql:4-39`  
   - *Issue:* `superadmin_delete_company` bypasses `prevent_audit_log_mutation` and `prevent_posted_invoice_item_mutation` to permanently delete `organizations`, `audit_logs`, and posted `sales_invoices`/`purchase_invoices` (violates GST 72-month retention and audit immutability). Should be suspend → archive.
3. **Suspended organizations still retain read/update/delete access**  
   - *Where:* `supabase/migrations/20261226000007_platform_superadmin_and_limits.sql:104-106`  
   - *Issue:* `enforce_org_limits()` only blocks `INSERT` when `status = 'suspended'`. Existing users in a suspended org can still read, update, and post invoices/payments.

### High
4. **Linting is broken**  
   - *Where:* `eslint.config.mjs:1`, `package.json`  
   - *Reproduce:* Run `node ./node_modules/eslint/bin/eslint.js src` → exits `2` (`Cannot find package 'typescript-eslint'`).
5. **Race condition in organization plan limits under concurrent inserts**  
   - *Where:* `supabase/migrations/20261226000007_platform_superadmin_and_limits.sql:98-130`  
   - *Issue:* `SELECT * INTO v_limits ...` does not lock the `organization_limits` row (`FOR UPDATE`), allowing concurrent requests to exceed `max_users`, `max_vehicles`, or `max_monthly_trips`.
6. **Self-escalation / last-owner removal risk in `organization_members`**  
   - *Where:* `supabase/migrations/20261226000001_identity_and_tenancy.sql:264`  
   - *Issue:* `"Admins can manage org members"` does not block an admin/owner from editing their own role/status or suspending/removing the last active `owner` in the organization.
7. **Pending invitations do not expire**  
   - *Where:* `supabase/migrations/20261226000007_platform_superadmin_and_limits.sql:68-78`  
   - *Issue:* `pending_owner_invitations` lacks an `expires_at` timestamp, and there is no company-level `staff` invitation flow in the UI.
8. **Missing CSP header & auth CAPTCHA / rate limiting**  
   - *Where:* `vercel.json`, `src/pages/auth/LoginPage.tsx`, `src/pages/auth/SignupPage.tsx`  
   - *Issue:* `vercel.json` has HSTS/frame/referrer headers but no `Content-Security-Policy`; auth forms have no CAPTCHA or brute-force rate limit config.

### Medium
9. **Rate/Amount rounding drift & missing server-side rate-override detection on Trip creation**  
   - *Where:* `src/components/operations/new-trip-form.tsx:310-355`, `src/lib/services/erp-service.ts`  
   - *Issue:* Editing total amount computes `(amt / qtyNum).toFixed(2)` in JS floats, and `createTripClient` inserts directly into `trips` without server-side comparison against `rate_cards` to flag `rate_overridden` / approval.
10. **Order status & Vehicle availability do not sync automatically with Trip lifecycle**  
    - *Where:* `src/pages/app/OperationsPage.tsx`, `src/components/operations/trips-board.tsx`  
    - *Issue:* Starting/delivering/cancelling a trip does not automatically update `vehicles.availability_status` or `orders.status`.
11. **Inconsistent mobile UI tokens, stray hex, and sub-14px text**  
    - *Where:* `160` hex occurrences and `23` `text-[10px]`/`text-[11px]` occurrences across `src/` (e.g., `src/components/layout/app-shell.tsx`, `src/components/operations/trips-board.tsx`).
12. **Unconnected / missing UI workflows**  
    - *Where:* `credit_notes`, `debit_notes`, `purchase_invoices` creation, file uploads (`delivery_documents`, `employee_documents`, receipts), edit/deactivate for customers/suppliers/vehicles/employees, and `notifications` / `audit_logs` viewers.

### Low
13. **Unused dependency `lucide-react` in `package.json`** (`0` imports in `src/`).
14. **DevDependency audit warnings** (`5` vulnerabilities in `vitest`/`jsdom`/`tinypool`/`parse5`, `0` in production deps).

---

**Step 1 complete. Waiting for your approval before starting Step 2 (Security), and please confirm how you would like to handle browser testing (Chrome remote debugging / local or staging Supabase seeded test accounts).**
