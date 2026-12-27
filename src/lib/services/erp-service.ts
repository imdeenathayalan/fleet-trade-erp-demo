import { getSupabase } from "@/lib/supabase/browser";
import {
  getFinancialYearLabel,
  getTodayKolkataDate,
  hasPermission,
  type ActiveTenantContext,
} from "@/lib/dal/context";

export async function fetchDashboardData(ctx: ActiveTenantContext) {
  const supabase = getSupabase();
  const orgId = ctx.organizationId;
  const today = getTodayKolkataDate();
  const thirtyDaysAhead = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

  const [kpisRes, recentTripsRes, maintRes, expiryDocsRes, auditRes, matRes, custRes, supRes, vehRes, drvCount] =
    await Promise.all([
      supabase.rpc("get_dashboard_kpis", { p_org_id: orgId, p_today: today }),
      supabase
        .from("trips")
        .select("id, trip_number, trip_date, operational_status, delivery_status, sales_amount_est, customer_id, material_id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("maintenance_records")
        .select("id, vehicle_id, service_type, next_due_date, status")
        .eq("organization_id", orgId)
        .neq("status", "completed")
        .limit(10),
      supabase
        .from("vehicle_documents")
        .select("id, vehicle_id, document_type, expiry_date")
        .eq("organization_id", orgId)
        .lte("expiry_date", thirtyDaysAhead)
        .order("expiry_date", { ascending: true })
        .limit(10),
      supabase
        .from("audit_logs")
        .select("id, action, entity_type, created_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase.from("materials").select("id, name", { count: "exact" }).eq("organization_id", orgId),
      supabase.from("customers").select("id, name", { count: "exact" }).eq("organization_id", orgId),
      supabase.from("suppliers").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      supabase.from("vehicles").select("id, registration_number", { count: "exact" }).eq("organization_id", orgId),
      supabase.from("employees").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("is_driver", true),
    ]);

  const custMap = new Map((custRes.data ?? []).map((c) => [c.id, { name: c.name }]));
  const matMap = new Map((matRes.data ?? []).map((m) => [m.id, { name: m.name }]));
  const vehMap = new Map((vehRes.data ?? []).map((v) => [v.id, { registration_number: v.registration_number }]));

  const recentTripsMapped = (recentTripsRes.data ?? []).map((t) => ({
    ...t,
    customers: custMap.get(t.customer_id) ?? null,
    materials: matMap.get(t.material_id) ?? null,
  }));
  const maintMapped = (maintRes.data ?? []).map((m) => ({
    ...m,
    vehicles: vehMap.get(m.vehicle_id) ?? null,
  }));
  const expiryMapped = (expiryDocsRes.data ?? []).map((d) => ({
    ...d,
    vehicles: vehMap.get(d.vehicle_id) ?? null,
  }));

  let kpi = Array.isArray(kpisRes.data) ? kpisRes.data[0] : kpisRes.data;

  // Fallback if get_dashboard_kpis RPC hasn't been applied to the live DB yet
  if (kpisRes.error) {
    const canAccounts = hasPermission(ctx, "accounts.invoices.view");
    const [tripsAll, vehiclesAll, salesAll, purchAll, approvalsPending] = await Promise.all([
      supabase
        .from("trips")
        .select("trip_date, operational_status, delivery_status")
        .eq("organization_id", orgId),
      supabase
        .from("vehicles")
        .select("availability_status")
        .eq("organization_id", orgId)
        .eq("is_active", true),
      canAccounts
        ? supabase
            .from("sales_invoices")
            .select("total_amount, balance_amount, due_date")
            .eq("organization_id", orgId)
            .eq("document_status", "posted")
        : Promise.resolve({ data: [] as { total_amount: number; balance_amount: number; due_date: string | null }[] }),
      canAccounts
        ? supabase
            .from("purchase_invoices")
            .select("total_amount, balance_amount")
            .eq("organization_id", orgId)
            .eq("document_status", "posted")
        : Promise.resolve({ data: [] as { total_amount: number; balance_amount: number }[] }),
      supabase
        .from("approval_requests")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .eq("status", "pending"),
    ]);

    const tRows = tripsAll.data ?? [];
    const vRows = vehiclesAll.data ?? [];
    const sRows = salesAll.data ?? [];
    const pRows = purchAll.data ?? [];

    kpi = {
      todays_trips: tRows.filter((t) => t.trip_date === today).length,
      pending_trips: tRows.filter((t) => ["draft", "assigned", "in_progress"].includes(t.operational_status)).length,
      completed_deliveries: tRows.filter((t) => t.operational_status === "delivered" && t.delivery_status === "verified").length,
      pending_confirmations: tRows.filter((t) => t.delivery_status === "submitted").length,
      active_vehicles: vRows.filter((v) => v.availability_status === "on_trip").length,
      available_vehicles: vRows.filter((v) => v.availability_status === "available").length,
      total_sales: sRows.reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
      purchase_expenses: pRows.reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
      receivables: sRows.reduce((s, r) => s + Number(r.balance_amount ?? 0), 0),
      payables: pRows.reduce((s, r) => s + Number(r.balance_amount ?? 0), 0),
      overdue_invoices: sRows.filter((r) => Number(r.balance_amount ?? 0) > 0 && r.due_date && r.due_date < today).length,
      pending_approvals: approvalsPending.count ?? 0,
    };
  }

  return {
    canViewAccounts: hasPermission(ctx, "accounts.invoices.view"),
    kpis: {
      todaysTrips: Number(kpi?.todays_trips ?? 0),
      pendingTrips: Number(kpi?.pending_trips ?? 0),
      completedDeliveries: Number(kpi?.completed_deliveries ?? 0),
      pendingDeliveryConfirmations: Number(kpi?.pending_confirmations ?? 0),
      activeVehicles: Number(kpi?.active_vehicles ?? 0),
      availableVehicles: Number(kpi?.available_vehicles ?? 0),
      totalSales: Number(kpi?.total_sales ?? 0),
      purchaseExpenses: Number(kpi?.purchase_expenses ?? 0),
      receivables: Number(kpi?.receivables ?? 0),
      payables: Number(kpi?.payables ?? 0),
      overdueInvoices: Number(kpi?.overdue_invoices ?? 0),
      pendingApprovals: Number(kpi?.pending_approvals ?? 0),
    },
    setupCounts: {
      materials: matRes.count ?? 0,
      customers: custRes.count ?? 0,
      suppliers: supRes.count ?? 0,
      vehicles: vehRes.count ?? 0,
      drivers: drvCount.count ?? 0,
      trips: (recentTripsRes.data ?? []).length,
    },
    maintenanceAlerts: maintMapped,
    documentExpiryAlerts: expiryMapped,
    recentActivities: auditRes.data ?? [],
    recentTrips: recentTripsMapped,
  };
}

export async function fetchTripReferenceData(orgId: string) {
  const supabase = getSupabase();
  const [customersRes, suppliersRes, quarriesRes, materialsRes, unitsRes, vehiclesRes, driversRes, ordersRes] =
    await Promise.all([
      supabase.from("customers").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("suppliers").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("quarries").select("id, name, supplier_id").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("materials").select("id, name, default_unit_id").eq("organization_id", orgId).eq("is_active", true).order("name"),
      supabase.from("units").select("id, code, name").eq("organization_id", orgId).eq("is_active", true).order("code"),
      supabase.from("vehicles").select("id, registration_number, vehicle_type, availability_status").eq("organization_id", orgId).eq("is_active", true).order("registration_number"),
      supabase.from("employees").select("id, full_name, employee_code").eq("organization_id", orgId).eq("is_driver", true).eq("status", "active").order("full_name"),
      supabase.from("orders").select("id, order_number, customer_id").eq("organization_id", orgId).in("status", ["open", "in_progress"]).order("created_at", { ascending: false }),
    ]);

  return {
    customers: customersRes.data ?? [],
    suppliers: suppliersRes.data ?? [],
    quarries: quarriesRes.data ?? [],
    materials: materialsRes.data ?? [],
    units: unitsRes.data ?? [],
    vehicles: vehiclesRes.data ?? [],
    drivers: driversRes.data ?? [],
    orders: ordersRes.data ?? [],
  };
}

export async function lookupApplicableRatesClient(
  orgId: string,
  params: {
    customerId?: string;
    supplierId?: string;
    materialId: string;
    unitId: string;
    tripDate?: string;
  }
) {
  const supabase = getSupabase();
  const dateStr = params.tripDate ?? getTodayKolkataDate();

  const [purchaseCardsRes, sellingCardsRes] = await Promise.all([
    supabase
      .from("rate_cards")
      .select("id, supplier_id, effective_from, effective_to, rate_card_items!inner(rate, material_id, unit_id)")
      .eq("organization_id", orgId)
      .eq("rate_type", "purchase")
      .eq("is_active", true)
      .lte("effective_from", dateStr)
      .eq("rate_card_items.material_id", params.materialId)
      .eq("rate_card_items.unit_id", params.unitId),
    supabase
      .from("rate_cards")
      .select("id, customer_id, effective_from, effective_to, rate_card_items!inner(rate, material_id, unit_id)")
      .eq("organization_id", orgId)
      .eq("rate_type", "selling")
      .eq("is_active", true)
      .lte("effective_from", dateStr)
      .eq("rate_card_items.material_id", params.materialId)
      .eq("rate_card_items.unit_id", params.unitId),
  ]);

  type CardRow = {
    id: string;
    supplier_id?: string | null;
    customer_id?: string | null;
    effective_from: string;
    effective_to: string | null;
    rate_card_items: { rate: number }[];
  };

  const isDateValid = (c: CardRow) => !c.effective_to || c.effective_to >= dateStr;

  const purchaseCards = ((purchaseCardsRes.data ?? []) as unknown as CardRow[])
    .filter((c) => isDateValid(c) && (c.supplier_id === null || c.supplier_id === params.supplierId))
    .sort((a, b) => {
      const aSpec = a.supplier_id && a.supplier_id === params.supplierId ? 1 : 0;
      const bSpec = b.supplier_id && b.supplier_id === params.supplierId ? 1 : 0;
      if (aSpec !== bSpec) return bSpec - aSpec;
      return b.effective_from.localeCompare(a.effective_from);
    });

  const sellingCards = ((sellingCardsRes.data ?? []) as unknown as CardRow[])
    .filter((c) => isDateValid(c) && (c.customer_id === null || c.customer_id === params.customerId))
    .sort((a, b) => {
      const aSpec = a.customer_id && a.customer_id === params.customerId ? 1 : 0;
      const bSpec = b.customer_id && b.customer_id === params.customerId ? 1 : 0;
      if (aSpec !== bSpec) return bSpec - aSpec;
      return b.effective_from.localeCompare(a.effective_from);
    });

  return {
    purchaseRate: purchaseCards[0]?.rate_card_items[0]?.rate ?? null,
    purchaseRateCardId: purchaseCards[0]?.id ?? null,
    sellingRate: sellingCards[0]?.rate_card_items[0]?.rate ?? null,
    sellingRateCardId: sellingCards[0]?.id ?? null,
  };
}

export async function createTripClient(
  ctx: ActiveTenantContext,
  input: {
    orderId?: string | null;
    customerId: string;
    supplierId: string;
    quarryId?: string | null;
    materialId: string;
    unitId: string;
    quantity: number;
    purchaseRate: number;
    sellingRate: number;
    vehicleId?: string | null;
    driverId?: string | null;
    tripDate: string;
    originLocation?: string;
    destinationLocation?: string;
    notes?: string;
  }
) {
  if (input.purchaseRate <= 0 || input.sellingRate <= 0) {
    throw new Error("Purchase rate and selling rate must be greater than 0");
  }

  const applicable = await lookupApplicableRatesClient(ctx.organizationId, {
    customerId: input.customerId,
    supplierId: input.supplierId,
    materialId: input.materialId,
    unitId: input.unitId,
    tripDate: input.tripDate,
  });

  const missingCard = applicable.purchaseRate === null || applicable.sellingRate === null;
  const purchaseDiffers =
    applicable.purchaseRate !== null &&
    Math.abs(Number(applicable.purchaseRate) - input.purchaseRate) > 0.0001;
  const sellingDiffers =
    applicable.sellingRate !== null &&
    Math.abs(Number(applicable.sellingRate) - input.sellingRate) > 0.0001;

  const isOverridden = purchaseDiffers || sellingDiffers;
  const canOverride = hasPermission(ctx, "operations.rates.override");
  if (isOverridden && !canOverride) {
    throw new Error("Rate override requires operations.rates.override permission");
  }

  const needsApproval = isOverridden || (missingCard && !canOverride);
  const supabase = getSupabase();
  const fy = getFinancialYearLabel(new Date(input.tripDate));
  const tripNumber = `TRP-${fy}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const hasAssignment = Boolean(input.vehicleId && input.driverId);

  const { data: trip, error } = await supabase
    .from("trips")
    .insert({
      organization_id: ctx.organizationId,
      branch_id: ctx.branchId,
      trip_number: tripNumber,
      order_id: input.orderId || null,
      customer_id: input.customerId,
      supplier_id: input.supplierId,
      quarry_id: input.quarryId || null,
      material_id: input.materialId,
      unit_id: input.unitId,
      quantity: input.quantity,
      purchase_rate_snapshot: input.purchaseRate,
      selling_rate_snapshot: input.sellingRate,
      purchase_rate_card_id: applicable.purchaseRateCardId,
      selling_rate_card_id: applicable.sellingRateCardId,
      rate_overridden: isOverridden,
      vehicle_id: input.vehicleId || null,
      driver_id: input.driverId || null,
      trip_date: input.tripDate,
      origin_location: input.originLocation || null,
      destination_location: input.destinationLocation || null,
      operational_status: hasAssignment ? "assigned" : "draft",
      delivery_status: "pending",
      billing_status: "not_billed",
      payment_status: "unpaid",
      approval_status: needsApproval ? "pending" : "not_required",
      notes: input.notes || null,
      created_by: ctx.userId,
    })
    .select("id, trip_number")
    .single();

  if (error || !trip) throw new Error(error?.message ?? "Failed to create trip");

  if (hasAssignment && input.vehicleId && input.driverId) {
    await supabase.from("trip_assignments").insert({
      organization_id: ctx.organizationId,
      trip_id: trip.id,
      vehicle_id: input.vehicleId,
      driver_id: input.driverId,
      assigned_by: ctx.userId,
    });
  }

  if (needsApproval) {
    await supabase.rpc("create_approval_request", {
      p_org_id: ctx.organizationId,
      p_request_type: "rate_override",
      p_entity_type: "trip",
      p_entity_id: trip.id,
      p_payload: {
        trip_number: trip.trip_number,
        purchase_rate: input.purchaseRate,
        selling_rate: input.sellingRate,
        missing_rate_card: missingCard,
      },
    });
  }

  return trip;
}
