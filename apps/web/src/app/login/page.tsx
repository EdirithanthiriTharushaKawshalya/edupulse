import Link from "next/link";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { emailField, passwordField } from "@/components/auth/fields";
import { loginAction } from "@/lib/auth/actions";

export default function Login() {
  return (
    <AuthLayout title="Sign in to EduPulse" description="Use the account provided by your teacher or administrator.">
      <AuthForm submit={loginAction} label="Sign in" fields={[emailField, passwordField]} />
      <Link href="/forgot-password" className="mt-5 block text-sm font-medium text-primary underline-offset-4 hover:underline">Forgot password?</Link>
      {process.env.NODE_ENV === "development" && process.env.EDUPULSE_DEMO_MODE === "true" && (
        <Link href="/demo" className="mt-4 block text-sm font-medium text-primary underline-offset-4 hover:underline">Open demo workspace</Link>
      )}
    </AuthLayout>
  );
}
