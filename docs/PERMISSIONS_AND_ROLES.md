# Roles & Granular Permissions Matrix

Authorization is enforced in PostgreSQL RLS policies and server-side DAL checks—never only in UI.

## Roles
1. **Owner (`owner`)**: Full access across all 6 navigation sections, approvals, settings, and multi-branch management.
2. **Dispatcher (`dispatcher`)**: Operations (orders, trips, vehicle/driver assignment, delivery verification), read-only fleet availability & rate cards.
3. **Accountant (`accountant`)**: Accounts (sales/purchase invoices, expense verification/approval, payments, advances, allocations, financial reports). **Cannot** view restricted HR salary/payroll records unless explicitly granted `hr.salary.view`.
4. **Fleet Manager (`fleet_manager`)**: Fleet (vehicles, fuel, odometer, maintenance, document expiry, vehicle expenses).
5. **HR Manager (`hr_manager`)**: People (employees, attendance, attendance corrections, leave, salary, payroll).
6. **Driver (`driver`)**: Simplified mobile-first portal (`/driver`) with 4 actions: Attendance, My Trips, Submit Expense, My Records. Denied access to accounting, other employees' records, and organization settings.

## Granular Permission Keys
- `dashboard.view`
- `operations.orders.view`, `operations.orders.manage`
- `operations.trips.view`, `operations.trips.create`, `operations.trips.assign`, `operations.trips.cancel`
- `operations.deliveries.submit`, `operations.deliveries.verify`
- `operations.rates.view`, `operations.rates.manage`, `operations.rates.override`
- `fleet.vehicles.view`, `fleet.vehicles.manage`
- `fleet.fuel.manage`, `fleet.maintenance.manage`
- `people.employees.view`, `people.employees.manage`
- `people.attendance.view`, `people.attendance.self`, `people.attendance.correct`
- `people.leave.manage`
- `hr.salary.view`, `hr.salary.manage`, `hr.payroll.manage`
- `accounts.invoices.view`, `accounts.invoices.create`, `accounts.invoices.post`, `accounts.invoices.reverse`
- `accounts.expenses.submit`, `accounts.expenses.view`, `accounts.expenses.approve`
- `accounts.payments.view`, `accounts.payments.manage`
- `reports.operational.view`, `reports.financial.view`, `reports.fleet.view`, `reports.hr.view`, `reports.export`
- `settings.org.manage`, `settings.users.manage`, `settings.masters.manage`, `approvals.manage`, `audit.view`
