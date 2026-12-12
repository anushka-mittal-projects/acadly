import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { listSubjects } from "@/lib/queries";
import { AssignmentsBoard } from "@/components/assignments/AssignmentsBoard";

export const dynamic = "force-dynamic";

export default async function AssignmentsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const subjects = await listSubjects(user.id);
  return <AssignmentsBoard subjects={subjects} />;
}
