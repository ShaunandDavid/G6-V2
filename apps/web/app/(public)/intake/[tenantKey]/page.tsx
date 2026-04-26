import { SectionHeader } from "@xenteck/ui";
import { IntakeForm } from "../../../../components/intake-form";
import { getPublicIntakePageContext } from "../../../../lib/platform";

export default async function TenantIntakePage({
  params
}: {
  params: Promise<{ tenantKey: string }>;
}) {
  const { tenantKey } = await params;
  const tenant = await getPublicIntakePageContext({ tenantKey });

  return (
    <main className="space-y-6">
      <SectionHeader
        eyebrow="Public Intake"
        title={`${tenant.organizationName} intake`}
        description={`Routing is pinned to ${tenant.officeName} so the lead lands in the correct office queue, audit trail, and secure intake boundary.`}
      />
      <IntakeForm tenantKey={tenant.tenantKey} officeKey={tenant.officeKey} />
    </main>
  );
}
