import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { listSubjects } from "@/lib/queries";
import { ProfileForm } from "@/components/profile/ProfileForm";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const subjects = await listSubjects(user.id);
  return (
    <ProfileForm
      email={user.email}
      profile={{
        fullName: user.profile.fullName,
        rollNumber: user.profile.rollNumber,
        course: user.profile.course,
        collegeName: user.profile.collegeName,
        currentYear: user.profile.currentYear,
        currentSemester: user.profile.currentSemester,
        notifyChat: user.profile.notifyChat,
        notifyBrowser: user.profile.notifyBrowser,
        notifyAssignments: user.profile.notifyAssignments,
        notifyExams: user.profile.notifyExams,
      }}
      subjects={subjects}
    />
  );
}
