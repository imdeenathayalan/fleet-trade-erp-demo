# Database Schema & Financial Integrity Specification

## 1. Identity & Tenancy
- `organizations`: Multi-tenant root (`id`, `name`, `legal_name`, `gstin`, `currency_code`, `financial_year_start_month`, `settings_json`).
- `branches`: Organization branches (`id`, `organization_id`, `name`, `code`, `address`, `is_active`).
- `profiles`: User profile linked to `auth.users(id)`.
- `roles`: System & custom roles per organization (`owner`, `dispatcher`, `accountant`, `fleet_manager`, `hr_manager`, `driver`).
- `permissions`: Global catalog of granular permission keys (e.g. `trips.create`, `invoices.post`, `hr.salary.view`).
- `role_permissions`: Maps roles to permissions.
- `organization_members`: Links `user_id` to `organization_id`, `role_id`, optional `branch_id`, `status`.
- `member_permissions`: Per-member permission overrides (grant/revoke).

## 2. Operations (Trip-Centric)
- `customers`, `suppliers`, `quarries` (linked to supplier or standalone), `materials`, `units`.
- `rate_cards` & `rate_card_items`: Separate `purchase` and `selling` rate cards with `effective_from`, `effective_to`, `material_id`, optional `supplier_id` / `customer_id`.
- `orders` & `order_items`: Customer orders that can spawn multiple trips.
- `trips`: Central operational entity connecting `order_id`, `customer_id`, `supplier_id`, `quarry_id`, `material_id`, `unit_id`, `quantity`, `purchase_rate_snapshot`, `selling_rate_snapshot`, `purchase_amount_est`, `sales_amount_est`, `vehicle_id`, `driver_id`.
  - **5 Independent Status Dimensions** (never merged):
    1. `operational_status`: `draft | assigned | in_progress | delivered | cancelled`
    2. `delivery_status`: `pending | submitted | verified | rejected`
    3. `billing_status`: `not_billed | partially_billed | fully_billed`
    4. `payment_status`: `unpaid | partially_paid | paid | overdue`
    5. `approval_status`: `not_required | pending | approved | rejected`
- `trip_assignments`: Vehicle & driver assignment history.
- `deliveries` & `delivery_documents`: Proof of delivery, weighbridge slips, verification status.

## 3. Fleet
- `vehicles`: Registration, type, capacity, availability status.
- `vehicle_documents`: Insurance, permits, fitness certificates, expiry dates.
- `fuel_entries`, `odometer_entries`, `maintenance_records`, `vehicle_expenses`.

## 4. People & HR
- `employees`: Linked optionally to `user_id`, branch, designation, sensitive flag.
- `employee_documents`: Licenses, IDs, contracts.
- `attendance_events` & `attendance_records`: Immutable correction history via `attendance_events`.
- `leave_requests`, `salary_records`, `payroll_records` (restricted by `hr.salary.view` / `hr.payroll.manage`).

## 5. Accounts (Document-Centric Finance)
- **Operational vs Financial vs Settlement Separation**:
  - `sales_invoices` & `sales_invoice_items` (supports consolidating multiple trips, partial/split invoicing via `invoice_trip_allocations`).
  - `purchase_invoices` & `purchase_invoice_items`.
  - `expense_bills` & `expense_bill_items` (supports both `trip_id` expenses and general business overhead where `trip_id IS NULL`; includes `idempotency_key` for duplicate protection).
  - `payments`, `payment_allocations`, `advances` (one payment can allocate across multiple invoices; advances can be allocated later).
  - `credit_notes`, `debit_notes` (controlled adjustments/reversals; posted invoices cannot be silently edited or deleted).
- **Monetary Accuracy**: All amounts use `NUMERIC(14,2)`, quantities `NUMERIC(14,3)`, rates `NUMERIC(14,4)`.
- **Atomic Invoice Numbering**: `document_sequences` + `public.next_document_number(org_id, doc_type, fy)` using row-level `FOR UPDATE` locking.

## 6. Governance
- `approval_requests`: Configurable workflow for rate overrides, high-value expenses, invoice reversals, attendance corrections, salary changes.
- `audit_logs`: Append-only audit trail.
- `notification_records`: Decoupled notifications.
- `document_sequences`: Concurrency-safe numbering.
