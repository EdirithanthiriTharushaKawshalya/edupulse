import { redirect } from "next/navigation";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { passwordFields } from "@/components/auth/fields";
import { initialPasswordAction } from "@/lib/auth/actions";
import { getWebIdentity, hasPasswordFlow } from "@/lib/auth/web-session";

export default async function PasswordPage() {
  const user = await getWebIdentity().catch(() => null);
  if (!user || !await hasPasswordFlow(user.sessionId, "initial").catch(() => false)) redirect("/login");
  return (
    <AuthLayout title="Replace your temporary password" description="Choose a new password before accessing your workspace.">
      <AuthForm submit={initialPasswordAction} label="Save new password" fields={passwordFields} />
    </AuthLayout>
  );
}
