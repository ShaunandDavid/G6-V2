import { redirect } from "next/navigation";
import { Card } from "@xenteck/ui";
import { LoginForm } from "../../components/login-form";
import { getOptionalServerSession } from "../../lib/auth";

export default async function StaffLoginPage({
  searchParams
}: {
  searchParams?: Promise<{ redirectTo?: string }>;
}) {
  const session = await getOptionalServerSession();
  if (session) {
    redirect("/staff/dashboard");
  }

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const redirectTo =
    resolvedSearchParams?.redirectTo?.startsWith("/") ? resolvedSearchParams.redirectTo : "/staff/dashboard";

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <LoginForm redirectTo={redirectTo} />
      {process.env.NODE_ENV !== "production" ? (
        <Card className="space-y-2">
          <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Local demo credentials</p>
          <p className="text-sm text-slate-300">
            <code>intake.manager@example.com</code> / <code>ShieldPI-local-demo-2026!</code>
          </p>
          <p className="text-sm text-slate-400">
            Other seeded users share the same local password: owner, admin, intake staff, reviewer, and after-hours
            operator.
          </p>
        </Card>
      ) : null}
      <Card className="space-y-3">
        <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Security posture</p>
        <p className="text-sm leading-6 text-slate-300">
          Staff sessions stay organization-scoped, office-aware, and role-aware so dashboard access follows the
          configured firm and office boundaries.
        </p>
      </Card>
    </main>
  );
}
