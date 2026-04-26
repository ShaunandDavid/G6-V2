import { redirect } from "next/navigation";

export default async function LoginPage({
  searchParams
}: {
  searchParams?: Promise<{ redirectTo?: string }>;
}) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const target =
    resolvedSearchParams?.redirectTo?.startsWith("/")
      ? `/staff?redirectTo=${encodeURIComponent(resolvedSearchParams.redirectTo)}`
      : "/staff";

  redirect(target);
}
