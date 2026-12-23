// Hostinger demo deployment bootstrap. This is intentionally isolated behind
// the dedicated build script; normal builds and local database seeds are unchanged.
process.env.SEED_DEMO = "1";
process.env.SEED_PASSWORD ??= "Clinic123!";

await import("./seed-prod.mjs");
