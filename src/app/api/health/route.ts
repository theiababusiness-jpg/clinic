// Bump RELEASE on each deployment-affecting change so external checks
// (curl https://clinic.marbrestaurant.com/api/health) can prove which
// build is live without access to the hosting panel.
const RELEASE = "db-bootstrap-2026-12-23b";

export function GET() {
  return Response.json({ ok: true, release: RELEASE });
}
