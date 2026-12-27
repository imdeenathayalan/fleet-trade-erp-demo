import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";
import { getSupabase } from "@/lib/supabase/browser";
import { getTodayKolkataDate } from "@/lib/dal/context";

function nextEmployeeCode(employees: { employee_code: string }[]): string {
  const used = new Set(employees.map((e) => e.employee_code.toUpperCase()));
  let num = employees.length + 1;
  while (used.has(`EMP-${String(num).padStart(3, "0")}`)) {
    num += 1;
  }
  return `EMP-${String(num).padStart(3, "0")}`;
}

export function PeopleActions({
  employees,
  canManageSalary,
  onChanged,
}: {
  employees: { id: string; full_name: string; employee_code: string }[];
  canManageSalary: boolean;
  onChanged?: () => void;
}) {
  const { ctx } = useAuth();
  const [tab, setTab] = useState<"employee" | "salary" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("Driver");
  const [isDriver, setIsDriver] = useState(true);
  const [phone, setPhone] = useState("");

  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? "");
  const [effectiveFrom, setEffectiveFrom] = useState(getTodayKolkataDate());
  const [basicSalary, setBasicSalary] = useState("");
  const [allowances, setAllowances] = useState("0");
  const [deductions, setDeductions] = useState("0");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const supabase = getSupabase();

    if (tab === "employee") {
      const autoCode = nextEmployeeCode(employees);
      const { error: err } = await supabase.from("employees").insert({
        organization_id: ctx.organizationId,
        branch_id: ctx.branchId,
        employee_code: autoCode,
        full_name: fullName.trim(),
        designation: designation.trim(),
        is_driver: isDriver,
        phone: phone.trim() || null,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setFullName("");
      setPhone("");
      setSuccess("Employee added.");
    } else if (tab === "salary") {
      const { error: err } = await supabase.from("salary_records").insert({
        organization_id: ctx.organizationId,
        employee_id: employeeId || employees[0]?.id || "",
        effective_from: effectiveFrom,
        basic_salary: Number(basicSalary),
        allowances: Number(allowances || 0),
        deductions: Number(deductions || 0),
        created_by: ctx.userId,
      });
      setSaving(false);
      if (err) return setError(err.message);
      setBasicSalary("");
      setSuccess("Salary record saved.");
    }

    setTab(null);
    onChanged?.();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setTab(tab === "employee" ? null : "employee")}>
          + Add Employee
        </Button>
        {canManageSalary && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setTab(tab === "salary" ? null : "salary")}
          >
            + Set Salary
          </Button>
        )}
      </div>

      {success && (
        <div className="rounded border border-[#C5DED4] bg-[#E8F2EE] px-3 py-2 text-xs text-[#1B5E4A]">
          {success}
        </div>
      )}
      {error && (
        <div className="rounded border border-[#E6C7C3] bg-[#F7EAE8] px-3 py-2 text-xs text-[#8A2C23]">
          {error}
        </div>
      )}

      {tab && (
        <Panel>
          <PanelHeader title={tab === "employee" ? "Add Employee / Driver" : "Set Salary Structure"} />
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-4 sm:items-end">
            {tab === "employee" ? (
              <>
                <div>
                  <label htmlFor="emp-name" className="mb-1 block text-xs font-medium text-ink">
                    Full Name *
                  </label>
                  <input
                    id="emp-name"
                    type="text"
                    required
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="emp-desig" className="mb-1 block text-xs font-medium text-ink">
                    Designation *
                  </label>
                  <input
                    id="emp-desig"
                    type="text"
                    required
                    placeholder="Driver, Supervisor..."
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="emp-phone" className="mb-1 block text-xs font-medium text-ink">
                    Phone
                  </label>
                  <input
                    id="emp-phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="10-digit mobile"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <label className="flex h-10 items-center gap-2 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={isDriver}
                    onChange={(e) => setIsDriver(e.target.checked)}
                  />
                  <span>Is Driver</span>
                </label>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="sal-emp" className="mb-1 block text-xs font-medium text-ink">
                    Employee *
                  </label>
                  <select
                    id="sal-emp"
                    required
                    value={employeeId || employees[0]?.id || ""}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="h-10 w-full rounded border border-border bg-surface px-2.5 text-sm"
                  >
                    <option value="">Select employee...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.employee_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sal-date" className="mb-1 block text-xs font-medium text-ink">
                    Effective From *
                  </label>
                  <input
                    id="sal-date"
                    type="date"
                    required
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sal-basic" className="mb-1 block text-xs font-medium text-ink">
                    Basic Salary *
                  </label>
                  <input
                    id="sal-basic"
                    type="number"
                    inputMode="decimal"
                    required
                    min="0"
                    placeholder="0.00"
                    value={basicSalary}
                    onChange={(e) => setBasicSalary(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sal-allow" className="mb-1 block text-xs font-medium text-ink">
                    Allowances
                  </label>
                  <input
                    id="sal-allow"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="0.00"
                    value={allowances}
                    onChange={(e) => setAllowances(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sal-ded" className="mb-1 block text-xs font-medium text-ink">
                    Deductions
                  </label>
                  <input
                    id="sal-ded"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="0.00"
                    value={deductions}
                    onChange={(e) => setDeductions(e.target.value)}
                    className="h-10 w-full rounded border border-border px-2.5 text-sm"
                  />
                </div>
              </>
            )}
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" className="h-10" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setTab(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
