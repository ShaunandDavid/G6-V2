import Link from "next/link";
import { Button, Card } from "@xenteck/ui";

export default function ForbiddenPage() {
  return (
    <main className="mx-auto max-w-2xl">
      <Card className="space-y-6">
        <p className="text-xs uppercase tracking-[0.28em] text-amber-300">Access restricted</p>
        <div className="space-y-3">
          <h1 className="text-4xl font-semibold text-white">You do not have access to that workspace or action.</h1>
          <p className="text-sm leading-7 text-slate-300">
            XenTeck Shield PI enforces organization scope, office scope, and role-based permissions on staff surfaces.
            Sign in with a different account or return to an allowed route.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/staff/dashboard">Go to dashboard</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/staff">Switch account</Link>
          </Button>
        </div>
      </Card>
    </main>
  );
}
