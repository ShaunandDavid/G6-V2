import { redirect } from "next/navigation";
import { Card, SectionHeader } from "@xenteck/ui";

export default function IntakePage() {
  const defaultTenantKey = process.env.DEFAULT_PUBLIC_TENANT_KEY?.trim();
  if (defaultTenantKey) {
    redirect(`/intake/${defaultTenantKey}`);
  }

  return (
    <main className="space-y-6">
      <SectionHeader
        eyebrow="Public Intake"
        title="Tenant context required"
        description="Public intake must be opened with an explicit firm tenant key so the submission resolves to the correct organization and intake office."
      />
      <Card className="space-y-4">
        <p className="text-sm leading-6 text-slate-300">
          Open a tenant-specific route such as <code>/intake/shield-demo</code>, or set{" "}
          <code>DEFAULT_PUBLIC_TENANT_KEY</code> when you want this path to route automatically.
        </p>
      </Card>
    </main>
  );
}
