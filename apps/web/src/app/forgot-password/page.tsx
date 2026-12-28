import Link from "next/link";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthForm } from "@/components/auth/auth-form";
import { emailField } from "@/components/auth/fields";
import { submitRecoveryRequest } from "@/features/administration/server/recovery-actions";

export default function ForgotPassword() {
  return (
    <AuthLayout title="Get help signing in" description="Send a message to the EduPulse administrator. Include your account email and a brief description. Leave passwords and verification codes out of the message.">
      <AuthForm submit={submitRecoveryRequest} label="Send to administrator" fields={[
        emailField,
        { name: "message", label: "Message to the administrator", type: "textarea", autocomplete: "off", maxLength: 1000 },
      ]} />
      <Link href="/login" className="mt-5 block text-sm font-medium text-primary">Back to sign in</Link>
    </AuthLayout>
  );
}
