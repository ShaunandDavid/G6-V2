import { Button, Card } from "@xenteck/ui";
import type { AuthenticatedSession } from "@xenteck/auth";

export function StaffSessionBar({ session }: { session: AuthenticatedSession }) {
  return (
    <Card className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-[0.28em] text-sky-200">Authenticated session</p>
        <p className="text-lg font-semibold text-white">
          {session.firstName} {session.lastName}
        </p>
        <p className="text-sm text-slate-400">
          {session.email} - org {session.organizationId}
          {session.officeId ? ` - office ${session.officeId}` : ""}
        </p>
        <p className="text-xs uppercase tracking-[0.24em] text-slate-500">{session.roles.join(" - ")}</p>
      </div>
      <form action="/api/auth/logout" method="post">
        <Button type="submit" variant="secondary">
          Sign out
        </Button>
      </form>
    </Card>
  );
}
