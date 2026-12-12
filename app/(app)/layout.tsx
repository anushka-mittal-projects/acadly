import { redirect } from "next/navigation";
import { currentUser, isOnboarded } from "@/lib/auth";
import { AppShell } from "@/components/shell/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!isOnboarded(user)) redirect("/onboarding");
  return (
    <AppShell
      user={{
        fullName: user.profile.fullName,
        email: user.email,
        course: user.profile.course,
        collegeName: user.profile.collegeName,
        semester: user.profile.currentSemester || user.profile.currentYear,
      }}
    >
      {children}
    </AppShell>
  );
}
