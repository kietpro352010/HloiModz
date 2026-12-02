import type { Metadata } from "next";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ForgotPasswordForm } from "../_components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Quên mật khẩu",
  description: "Hướng dẫn cấp lại mật khẩu tài khoản HLoi Mods qua kênh hỗ trợ chính thức.",
};

export default async function ForgotPasswordPage() {
  const settings = await getSiteSettings();
  const {
    email,
    discord_url,
    zalo_url,
    telegram_url,
    working_hours_start,
    working_hours_end,
  } = settings.support;

  return (
    <ForgotPasswordForm
      email={email}
      discordUrl={discord_url}
      zaloUrl={zalo_url}
      telegramUrl={telegram_url}
      workingHoursStart={working_hours_start}
      workingHoursEnd={working_hours_end}
    />
  );
}
