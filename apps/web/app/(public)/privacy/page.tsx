import { Card, SectionHeader } from "@xenteck/ui";

export default function PrivacyPage() {
  return (
    <main className="space-y-6">
      <SectionHeader
        eyebrow="Privacy + Consent"
        title="Privacy, consent, and secure handling"
        description="This product is built to keep intake data scoped, signed, and traceable. Each firm still needs approved privacy terms and communication disclosures that match its own practice and jurisdiction."
      />
      <Card className="max-w-3xl space-y-4 text-sm leading-8 text-slate-300">
        <p>Shield PI is designed to avoid sensitive data in query strings, analytics payloads, and edge logs. Secure uploads use signed URLs and protected storage namespaces.</p>
        <p>Before launch, the firm should publish its own reviewed privacy notice, SMS consent language, and retention policy anywhere the public intake and upload flows are exposed.</p>
      </Card>
    </main>
  );
}
