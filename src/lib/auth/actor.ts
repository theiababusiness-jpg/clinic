import type { Actor } from "@/modules/access/permissions";
import type { CurrentSession } from "./session";

export function actorFromSession(session: CurrentSession): Actor {
  return {
    userId: session.userId,
    tenantId: session.tenantId,
    role: session.role,
    branchIds: session.branchIds,
    patientRecordId: session.patientRecordId,
    breakGlass: session.breakGlass,
  };
}
