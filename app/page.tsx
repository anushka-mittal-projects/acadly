import { redirect } from "next/navigation";
import { currentUser, isOnboarded } from "@/lib/auth";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOnboarded(user)) redirect("/onboarding");
  redirect("/dashboard");
}
