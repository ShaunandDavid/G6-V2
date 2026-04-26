import Link from "next/link";
import { Button, Card } from "@xenteck/ui";

export default function Custom500Page() {
  return (
    <main className="mx-auto max-w-2xl">
      <Card className="space-y-6">
        <p className="text-xs uppercase tracking-[0.28em] text-rose-300">Staff system error</p>
        <div className="space-y-3">
          <h1 className="text-4xl font-semibold text-white">Something went wrong while loading this page.</h1>
          <p className="text-sm leading-7 text-slate-300">
            Please return to the staff workspace and try again. If the issue persists, contact your firm administrator.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/staff">Back to staff sign in</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/">Return home</Link>
          </Button>
        </div>
      </Card>
    </main>
  );
}
