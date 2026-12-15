import { AccessDenied } from "@/components/access-denied";
import { IntakeApp } from "@/components/intake/intake-app";
import { pageAccess } from "@/lib/authz/guard";

/** The phone form for agents in the field (Phase 6). Works offline once opened. */
export default async function IntakePage() {
  const { user, allowed } = await pageAccess("intake:submit", "intake");
  if (!allowed) return <AccessDenied />;
  return (
    <section data-testid="page-intake">
      <IntakeApp userId={user.userId} />
    </section>
  );
}
