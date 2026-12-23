import type { DbClient } from "@/lib/db";

/**
 * Full clinic export for subscription-end handover: every tenant-owned
 * table as JSON (sessions excluded). Document BYTES are not included;
 * storage keys are listed in `documents` so the clinic can collect files
 * from storage separately.
 */
export const EXPORT_TABLES = [
  "branches",
  "specialties",
  "services",
  "doctor_profiles",
  "doctor_schedules",
  "schedule_exceptions",
  "memberships",
  "patients",
  "patient_branches",
  "consents",
  "appointments",
  "appointment_transitions",
  "walk_ins",
  "waitlist_entries",
  "encounters",
  "treatment_plans",
  "treatment_plan_items",
  "plan_approvals",
  "invoices",
  "invoice_items",
  "payments",
  "clinical_records",
  "clinical_documents",
  "lab_orders",
  "inventory_items",
  "stock_movements",
  "tasks",
  "notification_templates",
  "notification_deliveries",
  "custom_field_schemas",
  "break_glass_grants",
] as const;

export async function collectFullExport(client: DbClient): Promise<{
  exportedAt: string;
  tables: Record<string, unknown[]>;
  counts: Record<string, number>;
}> {
  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const table of EXPORT_TABLES) {
    const res = await client.query(`SELECT * FROM "${table}" LIMIT 50000`);
    tables[table] = res.rows;
    counts[table] = res.rows.length;
  }
  return { exportedAt: new Date().toISOString(), tables, counts };
}
