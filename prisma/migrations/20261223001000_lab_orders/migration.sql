-- Lab workflow: order -> result entered -> doctor approval -> patient notified.

CREATE TYPE "LabOrderStatus" AS ENUM ('ORDERED', 'RESULT_ENTERED', 'APPROVED', 'REJECTED');

CREATE TABLE "lab_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "encounterId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "testNameAr" TEXT NOT NULL,
    "testNameEn" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'ROUTINE',
    "notes" TEXT,
    "status" "LabOrderStatus" NOT NULL DEFAULT 'ORDERED',
    "resultBody" TEXT,
    "resultDocumentId" TEXT,
    "resultRecordId" TEXT,
    "orderedById" TEXT NOT NULL,
    "resultEnteredById" TEXT,
    "resultEnteredAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "lab_orders_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_encounterId_fkey"
  FOREIGN KEY ("encounterId") REFERENCES "encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "doctor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_resultDocumentId_fkey"
  FOREIGN KEY ("resultDocumentId") REFERENCES "clinical_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_resultRecordId_fkey"
  FOREIGN KEY ("resultRecordId") REFERENCES "clinical_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "lab_orders_resultRecordId_key" ON "lab_orders"("resultRecordId");
CREATE INDEX "lab_orders_tenantId_patientId_status_idx"
  ON "lab_orders"("tenantId", "patientId", "status");
CREATE INDEX "lab_orders_tenantId_encounterId_idx"
  ON "lab_orders"("tenantId", "encounterId");

ALTER TABLE "lab_orders" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "lab_orders"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
