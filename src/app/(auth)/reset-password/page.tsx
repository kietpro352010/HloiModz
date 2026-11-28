import type { Metadata } from "next";
import { ResetPasswordForm } from "../_components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Đặt lại mật khẩu — HLoi Mods",
  description: "Thiết lập mật khẩu mới cho tài khoản HLoi Mods.",
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
