import { redirect } from "next/navigation";
import { CreateAccountForm } from "../../../components/create-account-form";
import { getOptionalServerSession } from "../../../lib/auth";

export default async function StaffCreateAccountPage() {
  const session = await getOptionalServerSession();
  if (session) {
    redirect("/staff/dashboard");
  }

  return (
    <main className="mx-auto max-w-2xl">
      <CreateAccountForm />
    </main>
  );
}
