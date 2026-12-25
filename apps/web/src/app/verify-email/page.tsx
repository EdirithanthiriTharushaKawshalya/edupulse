import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { verifyEmailAction } from "@/lib/auth/actions";
import { getWebIdentity } from "@/lib/auth/web-session";

export default async function VerifyEmail() {
  if (!await getWebIdentity().catch(() => null)) redirect("/login");
  return (
    <AuthLayout title="Verify your sign-in" description="Enter the six-digit code sent to your account email.">
      <AuthForm submit={verifyEmailAction} label="Verify code" fields={[{
        name: "code", label: "Verification code", type: "text", autocomplete: "one-time-code",
      }]} />
      <Link href="/login" className="mt-5 block text-sm font-medium text-primary">Back to sign in</Link>
    </AuthLayout>
  );
}
