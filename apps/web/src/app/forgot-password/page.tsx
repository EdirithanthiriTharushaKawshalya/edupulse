import Link from "next/link";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { emailField } from "@/components/auth/fields";
import { requestResetAction } from "@/lib/auth/actions";

export default function ForgotPassword() {
  return (
    <AuthLayout title="Reset your password" description="Request a secure reset link for your account email.">
      <AuthForm submit={requestResetAction} label="Send reset link" fields={[emailField]} />
      <Link href="/login" className="mt-5 block text-sm font-medium text-primary">Back to sign in</Link>
    </AuthLayout>
  );
}
