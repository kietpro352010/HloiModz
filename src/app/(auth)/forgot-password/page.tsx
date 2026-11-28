import type { Metadata } from "next";
import { ForgotPasswordForm } from "../_components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Quên mật khẩu — HLoi Mods",
  description: "Khôi phục quyền truy cập tài khoản HLoi Mods qua email.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
