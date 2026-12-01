import type { Metadata } from "next";
import { ForgotPasswordForm } from "../_components/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Quên mật khẩu",
  description: "Hướng dẫn cấp lại mật khẩu tài khoản HLoi Mods qua bộ phận hỗ trợ.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
