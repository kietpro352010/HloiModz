import { redirect } from "next/navigation";
import { getOptionalAuthContextFast } from "@/lib/auth/optional-auth";

export default async function ResetPasswordPage() {
  const ctx = await getOptionalAuthContextFast();
  if (ctx) {
    redirect("/account#change-password");
  }
  redirect("/forgot-password");
}
