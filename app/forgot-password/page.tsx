import { redirect } from "next/navigation";
import { currentUser, isOnboarded } from "@/lib/auth";
import { ForgotPasswordScreen } from "@/components/auth/PasswordRecovery";

export default async function ForgotPasswordPage() {
  const user = await currentUser();
  if (user) redirect(isOnboarded(user) ? "/dashboard" : "/onboarding");
  return <ForgotPasswordScreen />;
}
