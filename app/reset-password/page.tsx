import { ResetPasswordScreen } from "@/components/auth/PasswordRecovery";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return <ResetPasswordScreen token={String(params.token ?? "").trim()} />;
}
