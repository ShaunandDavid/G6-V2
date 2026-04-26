import Link from "next/link";
import { Button, Card } from "@xenteck/ui";

export default async function LeadStatusPage({
  params,
  searchParams
}: {
  params: Promise<{ leadId: string }>;
  searchParams: Promise<{ tenant?: string; office?: string; uploadToken?: string }>;
}) {
  const { leadId } = await params;
  const { tenant, office, uploadToken } = await searchParams;
  const uploadHref =
    tenant && uploadToken
      ? `/upload/${tenant}?leadId=${encodeURIComponent(leadId)}&token=${encodeURIComponent(uploadToken)}`
      : null;
  const bookingHref = tenant
    ? `/booking?tenant=${encodeURIComponent(tenant)}&leadId=${encodeURIComponent(leadId)}${office ? `&officeKey=${encodeURIComponent(office)}` : ""}`
    : "/booking";

  return (
    <main className="mx-auto max-w-3xl">
      <Card className="space-y-6 text-center">
        <p className="text-xs uppercase tracking-[0.32em] text-sky-300">Lead confirmation</p>
        <h1 className="text-4xl font-semibold text-white">Your intake is in the queue</h1>
        <p className="text-sm leading-7 text-slate-300">
          Reference ID <span className="font-semibold text-white">{leadId}</span>. The intake team has the details needed to start review, initiate follow-up, and send the secure packet if appropriate.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href={bookingHref}>Book a consult</Link>
          </Button>
          {uploadHref ? (
            <Button asChild variant="secondary">
              <Link href={uploadHref}>Upload documents securely</Link>
            </Button>
          ) : null}
        </div>
      </Card>
    </main>
  );
}
