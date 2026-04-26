import { SectionHeader } from "@xenteck/ui";
import { BookingFlow } from "../../../components/booking-flow";
import { getPublicBookingPageContext } from "../../../lib/platform";

export default async function BookingPage({
  searchParams
}: {
  searchParams: Promise<{ tenant?: string; officeKey?: string; leadId?: string }>;
}) {
  const params = await searchParams;
  const tenantKey = params.tenant ?? process.env.DEFAULT_PUBLIC_TENANT_KEY?.trim();
  const leadId = params.leadId;
  const officeKey = params.officeKey;

  let leadLabel: string | undefined;
  if (tenantKey && leadId) {
    try {
      const context = await getPublicBookingPageContext({
        tenantKey,
        ...(officeKey ? { officeKey } : {}),
        leadId
      });
      leadLabel = `${context.lead.firstName} ${context.lead.lastName}`;
    } catch {
      leadLabel = undefined;
    }
  }

  return (
    <main className="space-y-6">
      <SectionHeader
        eyebrow="Booking"
        title="Short-path consult scheduling"
        description="The consult booking path stays intentionally short so a lead can reserve protected time without falling out of the intake funnel."
      />
      <BookingFlow
        {...(tenantKey ? { tenantKey } : {})}
        {...(officeKey ? { officeKey } : {})}
        {...(leadId ? { leadId } : {})}
        {...(leadLabel ? { leadLabel } : {})}
      />
    </main>
  );
}
