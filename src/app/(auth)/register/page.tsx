import type { Metadata } from "next";
import { RegisterForm } from "../_components/RegisterForm";

export const metadata: Metadata = {
  title: "Đăng ký — HLoi Mods",
  description: "Tạo tài khoản HLoi Mods để nhận License Key tự động 24/7.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
