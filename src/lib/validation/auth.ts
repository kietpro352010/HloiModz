import { z } from "zod";
import { RESERVED_ADMIN_USERNAME, USERNAME_REGEX } from "@/lib/auth/username";

const COMMON_WEAK_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "88888888",
  "00000000",
  "11111111",
  "123123123",
  "12341234",
  "password",
  "password1",
  "password123",
  "qwerty123",
  "qwertyuiop",
  "matkhau123",
  "matkhau1234",
  "iloveyou",
  "admin123",
  "admin1234",
  "abcd1234",
  "abc12345",
  "hloimods",
  "letmein1",
  "welcome1",
]);

export function isWeakCommonPassword(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  if (COMMON_WEAK_PASSWORDS.has(normalized)) return true;
  // Block single repeated character passwords such as "aaaaaaaa" or "99999999"
  return /^(\S)\1+$/.test(normalized);
}

export const WEAK_PASSWORD_ERROR =
  "Mật khẩu quá phổ biến hoặc dễ đoán, vui lòng chọn mật khẩu an toàn hơn.";

export const strongPasswordSchema = z
  .string()
  .trim()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự.")
  .max(128, "Mật khẩu tối đa 128 ký tự.")
  .refine((val) => !isWeakCommonPassword(val), {
    message: WEAK_PASSWORD_ERROR,
  });

export const usernameFieldSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Tên đăng nhập phải có ít nhất 3 ký tự.")
  .max(32, "Tên đăng nhập tối đa 32 ký tự.")
  .regex(
    USERNAME_REGEX,
    "Tên đăng nhập chỉ gồm chữ thường, số và dấu gạch dưới (a-z, 0-9, _)."
  );

export const loginSchema = z.object({
  username: usernameFieldSchema,
  password: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mật khẩu.")
    .max(128, "Mật khẩu tối đa 128 ký tự."),
  turnstileToken: z.string().trim().optional(),
  next: z.string().trim().optional(),
});

export const registerSchema = z
  .object({
    username: usernameFieldSchema.refine(
      (val) => val !== RESERVED_ADMIN_USERNAME,
      {
        message: "Tên đăng nhập 'admin' đã được hệ thống sử dụng.",
      }
    ),
    fullName: z
      .string()
      .trim()
      .max(80, "Tên hiển thị tối đa 80 ký tự.")
      .optional(),
    password: strongPasswordSchema,
    confirmPassword: z
      .string()
      .trim()
      .min(1, "Vui lòng xác nhận mật khẩu."),
    turnstileToken: z.string().trim().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  username: usernameFieldSchema,
  turnstileToken: z.string().trim().optional(),
});

export const resetPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z
      .string()
      .trim()
      .min(1, "Vui lòng xác nhận mật khẩu."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp.",
    path: ["confirmPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
