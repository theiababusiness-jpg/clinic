/**
 * Minimal S3 client for document storage (SigV4 signed requests, no SDK
 * dependency). Environment (all optional locally):
 *   S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
 * When any of bucket/credentials is missing we fall back to local disk so
 * development needs zero configuration; production sets S3_* to activate.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function getS3Config(): S3Config | null {
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint: (process.env.S3_ENDPOINT ?? "https://s3.amazonaws.com").replace(/\/$/, ""),
    region: process.env.S3_REGION ?? "us-east-1",
    bucket,
    accessKeyId,
    secretAccessKey,
  };
}

function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function signHeaders(
  config: S3Config,
  method: string,
  key: string,
  body: Buffer,
  now: Date,
): Record<string, string> {
  const service = "s3";
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = `/${config.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const payloadHash = sha256Hex(body);
  const canonicalHeaders = `host:${new URL(config.endpoint).host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${config.region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, config.region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");
  return {
    host: new URL(config.endpoint).host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

async function s3Request(
  config: S3Config,
  method: "PUT" | "GET",
  key: string,
  body?: Buffer,
): Promise<Response> {
  const url = `${config.endpoint}/${config.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const headers = signHeaders(config, method, key, body ?? Buffer.alloc(0), new Date());
  return fetch(url, { method, headers, body: body ? new Uint8Array(body) : undefined });
}

function localBaseDir(): string {
  return process.env.DOCUMENT_STORAGE_DIR ?? path.join(os.tmpdir(), "clinic-saas-documents");
}

export async function storeDocumentAuto(input: {
  tenantId: string;
  patientId: string;
  buffer: Buffer;
  originalName: string;
}): Promise<string> {
  const safeName = path.basename(input.originalName).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "document";
  const key = `${input.tenantId}/${input.patientId}/${randomUUID()}-${safeName}`;
  const config = getS3Config();
  if (config) {
    const res = await s3Request(config, "PUT", key, input.buffer);
    if (!res.ok) throw new Error(`s3_put_failed:${res.status}`);
    return key;
  }
  const fullPath = path.join(localBaseDir(), key);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.buffer);
  return key;
}

export async function readDocumentAuto(key: string): Promise<Buffer> {
  const config = getS3Config();
  if (config) {
    const res = await s3Request(config, "GET", key);
    if (res.status === 404) {
      const err = new Error("ENOENT: document not found") as Error & { code?: string };
      err.code = "ENOENT";
      throw err;
    }
    if (!res.ok) throw new Error(`s3_get_failed:${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  const base = path.resolve(/*turbopackIgnore: true*/ localBaseDir());
  const fullPath = path.resolve(/*turbopackIgnore: true*/ base, key);
  if (!fullPath.startsWith(base + path.sep)) throw new Error("invalid_storage_key");
  return readFile(fullPath);
}

export function storageBackend(): "s3" | "local" {
  return getS3Config() ? "s3" : "local";
}
