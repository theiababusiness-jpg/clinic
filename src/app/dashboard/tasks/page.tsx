import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import TasksBoard, { type TaskItem } from "./tasks-board";

export const instant = false;

export default async function TasksPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;

  const canCreate = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"].includes(session.role);

  const data = await withTenant(tenantId, async (client) => {
    const tasksRes = await client.query<{
      id: string; title_ar: string; status: string;
      assignee_label: string; patient_label: string | null;
      due_text: string | null; assignee_id: string;
    }>(
      `SELECT t."id", t."titleAr" AS title_ar, t."status",
              COALESCE(u."name", '—') AS assignee_label,
              p."fullName" AS patient_label,
              t."dueAt"::text AS due_text,
              t."assigneeId" AS assignee_id
       FROM "tasks" t
       JOIN "users" u ON u."id" = t."assigneeId"
       LEFT JOIN "patients" p ON p."id" = t."patientId"
       ORDER BY t."createdAt" DESC LIMIT 100`,
    );
    const users = await client.query<{ id: string; label: string }>(
      `SELECT u."id", u."name" || ' (' || m."role" || ')' AS label
       FROM "memberships" m JOIN "users" u ON u."id" = m."userId"
       ORDER BY u."name" ASC`,
    );
    const patients = await client.query<{ id: string; label: string }>(
      `SELECT "id", "fullName" AS label FROM "patients" ORDER BY "fullName" ASC LIMIT 100`,
    );
    const branches = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "branches" ORDER BY "name_ar" ASC`,
    );
    return {
      tasks: tasksRes.rows.map(
        (t): TaskItem => ({
          id: t.id,
          titleAr: t.title_ar,
          status: t.status,
          assigneeLabel: t.assignee_label,
          patientLabel: t.patient_label,
          dueLabel: t.due_text ? t.due_text.slice(0, 10) : null,
          isMine: t.assignee_id === session.userId,
        }),
      ),
      users: users.rows,
      patients: patients.rows,
      branches: branches.rows,
    };
  });

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <p className="text-sm text-slate-500">
        <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">المهام الداخلية</h1>
      <p className="mt-2 text-slate-600">مهام بسيطة بمسؤول وحالة ووقت إنجاز.</p>
      <div className="mt-6">
        <TasksBoard
          tasks={data.tasks}
          users={data.users}
          patients={data.patients}
          branches={data.branches}
          canCreate={canCreate}
        />
      </div>
    </main>
    </DashboardShell>
  );
}
