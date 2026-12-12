import { redirect } from "next/navigation";
import { currentUser, isOnboarded } from "@/lib/auth";
import { AuthScreen } from "@/components/auth/AuthScreen";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await currentUser();
  if (user) redirect(isOnboarded(user) ? "/dashboard" : "/onboarding");
  const params = await searchParams;
  return <AuthScreen mode="signup" initialError={params.error} />;
}
