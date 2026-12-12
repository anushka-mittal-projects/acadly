import { redirect } from "next/navigation";
import { currentUser, isOnboarded } from "@/lib/auth";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";

export default async function OnboardingPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (isOnboarded(user)) redirect("/dashboard");
  return <OnboardingFlow userName={user.profile.fullName || "there"} />;
}
