import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { listSubjects } from "@/lib/queries";
import { NotesBoard } from "@/components/notes/NotesBoard";

export const dynamic = "force-dynamic";

export default async function NotesPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const subjects = await listSubjects(user.id);
  return <NotesBoard subjects={subjects} />;
}
