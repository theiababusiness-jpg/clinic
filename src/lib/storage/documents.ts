import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Local document storage adapter (dev). Production swaps this module for an
 * S3-compatible implementation with the same key scheme:
 *   {tenantId}/{patientId}/{uuid}-{sanitizedName}
 * Keys are always server-generated; client filenames are never trusted.
 */
function baseDir(): string {
  return process.env.DOCUMENT_STORAGE_DIR ?? path.join(os.tmpdir(), "clinic-saas-documents");
}

function sanitizeName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return (base || "document").slice(0, 80);
}

export async function storeDocument(input: {
  tenantId: string;
  patientId: string;
  buffer: Buffer;
  originalName: string;
}): Promise<string> {
  const key = `${input.tenantId}/${input.patientId}/${randomUUID()}-${sanitizeName(input.originalName)}`;
  const fullPath = path.join(baseDir(), key);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.buffer);
  return key;
}

export async function readDocument(key: string): Promise<Buffer> {
  const base = path.resolve(/*turbopackIgnore: true*/ baseDir());
  const fullPath = path.resolve(/*turbopackIgnore: true*/ base, key);
  if (!fullPath.startsWith(base + path.sep)) {
    throw new Error("invalid_storage_key");
  }
  return readFile(fullPath);
}
