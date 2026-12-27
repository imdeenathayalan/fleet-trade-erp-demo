export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OperationalStatus = "draft" | "assigned" | "in_progress" | "delivered" | "cancelled";
export type DeliveryStatus = "pending" | "submitted" | "verified" | "rejected";
export type BillingStatus = "not_billed" | "partially_billed" | "fully_billed";
export type PaymentStatus = "unpaid" | "partially_paid" | "paid" | "overdue";
export type ApprovalStatus = "not_required" | "pending" | "approved" | "rejected";
export type DocumentStatus = "draft" | "posted" | "reversed" | "cancelled";

type TableDef<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      organizations: TableDef<{
        id: string;
        name: string;
        legal_name: string | null;
        gstin: string | null;
        pan: string | null;
        currency_code: string;
        financial_year_start_month: number;
        require_delivery_verification_before_billing: boolean;
        expense_approval_threshold: number;
        address: string | null;
        phone: string | null;
        email: string | null;
        settings_json: Json;
        created_at: string;
        updated_at: string;
      }>;
      branches: TableDef<{
        id: string;
        organization_id: string;
        name: string;
        code: string;
        address: string | null;
        phone: string | null;
        is_head_office: boolean;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      profiles: TableDef<{
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        default_organization_id: string | null;
        created_at: string;
        updated_at: string;
      }>;
      roles: TableDef<{
        id: string;
        organization_id: string;
        slug: string;
        name: string;
        description: string | null;
        is_system: boolean;
        created_at: string;
      }>;
      role_permissions: TableDef<{
        role_id: string;
        permission_key: string;
      }>;
      organization_members: TableDef<{
        id: string;
        organization_id: string;
        user_id: string;
        role_id: string;
        branch_id: string | null;
        status: "invited" | "active" | "suspended";
        invited_by: string | null;
        created_at: string;
        updated_at: string;
      }>;
      member_permissions: TableDef<{
        member_id: string;
        permission_key: string;
        effect: "allow" | "deny";
      }>;
      customers: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        name: string;
        gstin: string | null;
        phone: string | null;
        email: string | null;
        billing_address: string | null;
        credit_limit: number;
        payment_terms_days: number;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      suppliers: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        name: string;
        gstin: string | null;
        phone: string | null;
        email: string | null;
        address: string | null;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      quarries: TableDef<{
        id: string;
        organization_id: string;
        supplier_id: string | null;
        name: string;
        location: string | null;
        permit_number: string | null;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      units: TableDef<{
        id: string;
        organization_id: string;
        code: string;
        name: string;
        is_active: boolean;
      }>;
      materials: TableDef<{
        id: string;
        organization_id: string;
        name: string;
        hsn_code: string | null;
        default_unit_id: string | null;
        default_tax_rate: number;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      rate_cards: TableDef<{
        id: string;
        organization_id: string;
        rate_type: "purchase" | "selling";
        name: string;
        supplier_id: string | null;
        customer_id: string | null;
        effective_from: string;
        effective_to: string | null;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      rate_card_items: TableDef<{
        id: string;
        organization_id: string;
        rate_card_id: string;
        material_id: string;
        unit_id: string;
        rate: number;
        created_at: string;
      }>;
      vehicles: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        registration_number: string;
        vehicle_type: string;
        capacity_tons: number | null;
        current_odometer: number;
        availability_status: "available" | "on_trip" | "maintenance" | "inactive";
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }>;
      vehicle_documents: TableDef<{
        id: string;
        organization_id: string;
        vehicle_id: string;
        document_type: string;
        document_number: string | null;
        issued_date: string | null;
        expiry_date: string;
        storage_path: string | null;
        created_at: string;
      }>;
      fuel_entries: TableDef<{
        id: string;
        organization_id: string;
        vehicle_id: string;
        trip_id: string | null;
        fuel_date: string;
        liters: number;
        rate_per_liter: number;
        total_amount: number;
        odometer_reading: number | null;
        station_name: string | null;
        created_by: string;
        created_at: string;
      }>;
      maintenance_records: TableDef<{
        id: string;
        organization_id: string;
        vehicle_id: string;
        service_date: string;
        service_type: string;
        description: string | null;
        cost: number;
        next_due_date: string | null;
        next_due_km: number | null;
        status: "scheduled" | "in_progress" | "completed";
        created_by: string;
        created_at: string;
      }>;
      employees: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        user_id: string | null;
        employee_code: string;
        full_name: string;
        designation: string;
        is_driver: boolean;
        license_number: string | null;
        license_expiry: string | null;
        phone: string | null;
        email: string | null;
        join_date: string;
        status: "active" | "on_leave" | "terminated";
        created_at: string;
        updated_at: string;
      }>;
      attendance_records: TableDef<{
        id: string;
        organization_id: string;
        employee_id: string;
        attendance_date: string;
        status: "present" | "absent" | "half_day" | "leave" | "holiday";
        check_in_at: string | null;
        check_out_at: string | null;
        notes: string | null;
        created_at: string;
        updated_at: string;
      }>;
      attendance_events: TableDef<{
        id: string;
        organization_id: string;
        attendance_record_id: string;
        previous_status: string | null;
        new_status: string;
        reason: string;
        changed_by: string;
        created_at: string;
      }>;
      leave_requests: TableDef<{
        id: string;
        organization_id: string;
        employee_id: string;
        leave_type: string;
        start_date: string;
        end_date: string;
        reason: string | null;
        status: string;
        reviewed_by: string | null;
        created_at: string;
      }>;
      salary_records: TableDef<{
        id: string;
        organization_id: string;
        employee_id: string;
        effective_from: string;
        basic_salary: number;
        allowances: number;
        deductions: number;
        net_monthly_salary: number;
        created_by: string;
        created_at: string;
      }>;
      orders: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        order_number: string;
        customer_id: string;
        order_date: string;
        expected_delivery_date: string | null;
        status: string;
        notes: string | null;
        created_by: string;
        created_at: string;
        updated_at: string;
      }>;
      trips: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        trip_number: string;
        order_id: string | null;
        customer_id: string;
        supplier_id: string;
        quarry_id: string | null;
        material_id: string;
        unit_id: string;
        quantity: number;
        purchase_rate_snapshot: number;
        selling_rate_snapshot: number;
        purchase_rate_card_id: string | null;
        selling_rate_card_id: string | null;
        rate_overridden: boolean;
        purchase_amount_est: number;
        sales_amount_est: number;
        vehicle_id: string | null;
        driver_id: string | null;
        trip_date: string;
        origin_location: string | null;
        destination_location: string | null;
        operational_status: OperationalStatus;
        delivery_status: DeliveryStatus;
        billing_status: BillingStatus;
        payment_status: PaymentStatus;
        approval_status: ApprovalStatus;
        notes: string | null;
        created_by: string;
        created_at: string;
        updated_at: string;
      }>;
      trip_assignments: TableDef<{
        id: string;
        organization_id: string;
        trip_id: string;
        vehicle_id: string;
        driver_id: string;
        assigned_by: string;
        assigned_at: string;
        notes: string | null;
      }>;
      deliveries: TableDef<{
        id: string;
        organization_id: string;
        trip_id: string;
        delivered_quantity: number;
        weighbridge_slip_no: string | null;
        delivered_at: string;
        submitted_by: string;
        verification_status: string;
        verified_by: string | null;
        verified_at: string | null;
        rejection_reason: string | null;
        notes: string | null;
      }>;
      sales_invoices: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        invoice_number: string;
        financial_year: string;
        customer_id: string;
        invoice_date: string;
        due_date: string | null;
        currency_code: string;
        subtotal: number;
        tax_amount: number;
        total_amount: number;
        paid_amount: number;
        balance_amount: number;
        document_status: DocumentStatus;
        payment_status: PaymentStatus;
        posted_snapshot: Json | null;
        posted_at: string | null;
        posted_by: string | null;
        notes: string | null;
        created_by: string;
        created_at: string;
        updated_at: string;
      }>;
      sales_invoice_items: TableDef<{
        id: string;
        organization_id: string;
        sales_invoice_id: string;
        trip_id: string | null;
        material_id: string | null;
        description: string;
        hsn_code: string | null;
        quantity: number;
        rate: number;
        tax_rate: number;
        line_subtotal: number;
        line_tax: number;
        line_total: number;
      }>;
      invoice_trip_allocations: TableDef<{
        id: string;
        organization_id: string;
        sales_invoice_id: string;
        trip_id: string;
        billed_quantity: number;
        billed_amount: number;
        created_at: string;
      }>;
      purchase_invoices: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        invoice_number: string;
        supplier_invoice_ref: string | null;
        financial_year: string;
        supplier_id: string;
        invoice_date: string;
        due_date: string | null;
        currency_code: string;
        subtotal: number;
        tax_amount: number;
        total_amount: number;
        paid_amount: number;
        balance_amount: number;
        document_status: DocumentStatus;
        payment_status: PaymentStatus;
        posted_snapshot: Json | null;
        posted_at: string | null;
        posted_by: string | null;
        notes: string | null;
        created_by: string;
        created_at: string;
        updated_at: string;
      }>;
      expense_bills: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        bill_number: string;
        expense_scope: "trip" | "general";
        trip_id: string | null;
        vehicle_id: string | null;
        category: string;
        expense_date: string;
        vendor_name: string | null;
        amount: number;
        tax_amount: number;
        total_amount: number;
        paid_amount: number;
        approval_status: "pending" | "approved" | "rejected";
        payment_status: "unpaid" | "partially_paid" | "paid";
        receipt_storage_path: string | null;
        idempotency_key: string | null;
        submitted_by: string;
        approved_by: string | null;
        approved_at: string | null;
        rejection_reason: string | null;
        notes: string | null;
        created_at: string;
        updated_at: string;
      }>;
      payments: TableDef<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        payment_number: string;
        direction: "incoming" | "outgoing";
        party_type: "customer" | "supplier" | "employee" | "other";
        customer_id: string | null;
        supplier_id: string | null;
        payment_date: string;
        payment_mode: "bank_transfer" | "upi" | "cheque" | "cash" | "card" | "other";
        reference_number: string | null;
        amount: number;
        allocated_amount: number;
        unallocated_amount: number;
        is_advance: boolean;
        idempotency_key: string | null;
        notes: string | null;
        created_by: string;
        created_at: string;
      }>;
      advances: TableDef<{
        id: string;
        organization_id: string;
        payment_id: string;
        party_type: string;
        customer_id: string | null;
        supplier_id: string | null;
        employee_id: string | null;
        original_amount: number;
        remaining_amount: number;
        status: string;
        created_at: string;
      }>;
      approval_requests: TableDef<{
        id: string;
        organization_id: string;
        request_type: string;
        entity_type: string;
        entity_id: string;
        requested_by: string;
        status: string;
        reviewed_by: string | null;
        reviewed_at: string | null;
        decision_notes: string | null;
        payload: Json;
        created_at: string;
      }>;
      audit_logs: TableDef<{
        id: string;
        organization_id: string;
        actor_id: string | null;
        action: string;
        entity_type: string;
        entity_id: string | null;
        previous_values: Json | null;
        new_values: Json | null;
        approval_request_id: string | null;
        created_at: string;
      }>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      bootstrap_organization: {
        Args: {
          p_name: string;
          p_legal_name?: string | null;
          p_gstin?: string | null;
          p_branch_name?: string;
          p_branch_code?: string;
        };
        Returns: string;
      };
      next_document_number: {
        Args: {
          p_org_id: string;
          p_doc_type: string;
          p_fy: string;
          p_default_prefix?: string;
        };
        Returns: string;
      };
      allocate_payment_to_invoices: {
        Args: {
          p_org_id: string;
          p_payment_id: string;
          p_allocations: Json;
        };
        Returns: void;
      };
      driver_start_trip: {
        Args: { p_trip_id: string };
        Returns: void;
      };
      create_approval_request: {
        Args: {
          p_org_id: string;
          p_request_type: string;
          p_entity_type: string;
          p_entity_id: string;
          p_payload?: Json;
        };
        Returns: string;
      };
      post_sales_invoice: {
        Args: { p_org_id: string; p_invoice_id: string };
        Returns: void;
      };
      create_consolidated_sales_invoice: {
        Args: {
          p_org_id: string;
          p_customer_id: string;
          p_invoice_date: string;
          p_due_date: string | null;
          p_trip_ids: string[];
          p_notes?: string | null;
        };
        Returns: { id: string; invoice_number: string }[];
      };
      record_and_allocate_payment: {
        Args: {
          p_org_id: string;
          p_direction: string;
          p_party_type: string;
          p_customer_id: string | null;
          p_supplier_id: string | null;
          p_payment_date: string;
          p_payment_mode: string;
          p_reference_number: string | null;
          p_amount: number;
          p_is_advance: boolean;
          p_idempotency_key: string | null;
          p_allocations?: Json;
        };
        Returns: { id: string; payment_number: string }[];
      };
      get_my_tenant_context: {
        Args: Record<PropertyKey, never>;
        Returns: {
          user_id: string;
          email: string;
          full_name: string;
          organization_id: string;
          organization_name: string;
          currency_code: string;
          branch_id: string | null;
          role_slug: string;
          role_name: string;
          permissions: string[];
        }[];
      };
      get_dashboard_kpis: {
        Args: { p_org_id: string; p_today?: string };
        Returns: {
          todays_trips: number;
          pending_trips: number;
          completed_deliveries: number;
          pending_confirmations: number;
          active_vehicles: number;
          available_vehicles: number;
          total_sales: number;
          purchase_expenses: number;
          receivables: number;
          payables: number;
          overdue_invoices: number;
          pending_approvals: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
