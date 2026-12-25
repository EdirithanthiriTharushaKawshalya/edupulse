import { redirect } from "next/navigation";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { passwordFields } from "@/components/auth/fields";
import { resetPasswordAction } from "@/lib/auth/actions";
import { getWebIdentity, hasPasswordFlow } from "@/lib/auth/web-session";

export default async function PasswordPage() {
  const user = await getWebIdentity().catch(() => null);
  if (!user || !await hasPasswordFlow(user.sessionId, "recovery").catch(() => false)) redirect("/login");
  return (
    <AuthLayout title="Choose a new password" description="Enter and confirm a new password for your account.">
      <AuthForm submit={resetPasswordAction} label="Save new password" fields={passwordFields} />
    </AuthLayout>
  );
}
