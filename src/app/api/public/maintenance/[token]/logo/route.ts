import { NextResponse } from "next/server";
import { findTenantLink, getTenantLinkDb } from "@/lib/db/scoped";

/**
 * GET /api/public/maintenance/[token]/logo: the company logo on the tenant's
 * report page (design gaps D18). Like the report route, the secret token is
 * the permission: it reaches only the logo of the company that owns the
 * unit. A wrong or replaced token, or no logo, answers 404 and nothing else.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/public/maintenance/[token]/logo">,
) {
  const { token } = await ctx.params;
  const link = await findTenantLink(token);
  if (!link) return NextResponse.json({ error: "notFound" }, { status: 404 });
  const org = await getTenantLinkDb(link).organization.findFirst({
    select: { logo: true, logoMime: true },
  });
  if (!org?.logo || !org.logoMime) return NextResponse.json({ error: "notFound" }, { status: 404 });
  return new Response(new Uint8Array(org.logo), {
    headers: {
      "Content-Type": org.logoMime,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
