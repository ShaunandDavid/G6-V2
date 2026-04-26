import { SectionHeader } from "@xenteck/ui";
import { AdminSettingsForm } from "../../../components/admin-settings-form";
import { StaffSessionBar } from "../../../components/staff-session-bar";
import { requirePageSession } from "../../../lib/auth";

export default async function SettingsPage() {
  const session = await requirePageSession("settings.manage");

  return (
    <main className="space-y-6">
      <StaffSessionBar session={session} />
      <SectionHeader
        eyebrow="Admin + Configuration"
        title="Routing, templates, and operational controls"
        description="Settings are organized around the real intake levers: office hours, after-hours rules, templates, assignment logic, source mapping, webhook replay, and audit review."
      />
      <AdminSettingsForm />
    </main>
  );
}
