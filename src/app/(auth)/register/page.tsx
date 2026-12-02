import type { Metadata } from "next";
import { RegisterForm } from "../_components/RegisterForm";

export const metadata: Metadata = {
  title: "Đăng ký",
  description:
    "Tạo tài khoản HLoi Mods để nạp ví VietQR, đặt mua License Key và theo dõi đơn hàng.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
