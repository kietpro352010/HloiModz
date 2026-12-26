"use client";

import { KeyRound, Loader2, LogIn, UserPlus } from "lucide-react";
import { useId, useState, useTransition } from "react";
import {
  inlineLoginAction,
  inlineRegisterAction,
} from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import {
  isNextRouterSignalError,
  isStaleDeploymentActionError,
  tryRecoverFromStaleDeployment,
} from "@/lib/utils/deployment-skew";

export interface InlineQuickAuthProps {
  onAuthenticated: () => void | Promise<void>;
  compactTitle?: string;
}

export function InlineQuickAuth({
  onAuthenticated,
  compactTitle = "Đăng nhập / Đăng ký 5 giây để thanh toán ngay",
}: InlineQuickAuthProps) {
  const idPrefix = useId();
  const usernameInputId = `${idPrefix}-username`;
  const passwordInputId = `${idPrefix}-password`;
  const confirmPasswordInputId = `${idPrefix}-confirm-password`;
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    startTransition(async () => {
      try {
        if (tab === "login") {
          const res = await inlineLoginAction({
            username: username.trim(),
            password,
            turnstileToken,
          });
          if (!res.ok) {
            setErrorMsg(res.message ?? "Đăng nhập thất bại.");
            setTurnstileToken("");
            setTurnstileResetKey((prev) => prev + 1);
            return;
          }
          await onAuthenticated();
          return;
        }

        if (password !== confirmPassword) {
          setErrorMsg("Mật khẩu xác nhận không khớp.");
          return;
        }

        const res = await inlineRegisterAction({
          username: username.trim(),
          password,
          confirmPassword,
          turnstileToken,
        });
        if (!res.ok) {
          setErrorMsg(res.message ?? "Đăng ký tài khoản thất bại.");
          setTurnstileToken("");
          setTurnstileResetKey((prev) => prev + 1);
          return;
        }
        if (res.requiresManualLogin) {
          setTab("login");
          setPassword("");
          setConfirmPassword("");
          setTurnstileToken("");
          setTurnstileResetKey((prev) => prev + 1);
          setStatusMsg(
            res.message ?? "Tạo tài khoản thành công! Vui lòng đăng nhập."
          );
          return;
        }
        await onAuthenticated();
      } catch (err) {
        if (isNextRouterSignalError(err)) {
          throw err;
        }
        if (isStaleDeploymentActionError(err)) {
          if (tryRecoverFromStaleDeployment()) {
            return;
          }
          setErrorMsg(
            "Hệ thống vừa cập nhật phiên bản mới. Vui lòng bấm Ctrl + Shift + R tải lại trang rồi thử lại."
          );
          return;
        }
        setErrorMsg(
          "Không thể kết nối máy chủ xác thực lúc này. Vui lòng thử lại."
        );
      }
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--bg-primary)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1447E6]">
          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{compactTitle}</span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] p-1">
        <button
          type="button"
          aria-pressed={tab === "login"}
          onClick={() => {
            if (tab !== "login") {
              setTurnstileToken("");
              setTurnstileResetKey((prev) => prev + 1);
            }
            setTab("login");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex min-h-10 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
            tab === "login"
              ? "bg-[var(--accent-solid,#193CB8)] text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đăng nhập</span>
        </button>
        <button
          type="button"
          aria-pressed={tab === "register"}
          onClick={() => {
            if (tab !== "register") {
              setTurnstileToken("");
              setTurnstileResetKey((prev) => prev + 1);
            }
            setTab("register");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex min-h-10 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
            tab === "register"
              ? "bg-[var(--accent-solid,#193CB8)] text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tạo tài khoản</span>
        </button>
      </div>

      <form noValidate onSubmit={handleSubmit} className="space-y-2.5">
        <div>
          <label
            htmlFor={usernameInputId}
            className="mb-1 block text-[11px] font-medium text-slate-600"
          >
            Tên đăng nhập
          </label>
          <input
            id={usernameInputId}
            name="username"
            type="text"
            required
            minLength={3}
            maxLength={32}
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="vd: zerox_user01"
            disabled={isPending}
            className="w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500"
          />
        </div>

        <div>
          <label
            htmlFor={passwordInputId}
            className="mb-1 block text-[11px] font-medium text-slate-600"
          >
            Mật khẩu
          </label>
          <input
            id={passwordInputId}
            name="password"
            type="password"
            required
            minLength={tab === "register" ? 7 : 6}
            autoComplete={tab === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              tab === "register"
                ? "Trên 6 ký tự, có chữ & số..."
                : "Nhập mật khẩu..."
            }
            disabled={isPending}
            className="w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500"
          />
        </div>

        {tab === "register" && (
          <div>
            <label
              htmlFor={confirmPasswordInputId}
              className="mb-1 block text-[11px] font-medium text-slate-600"
            >
              Nhập lại mật khẩu
            </label>
            <input
              id={confirmPasswordInputId}
              name="confirmPassword"
              type="password"
              required
              minLength={7}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Xác nhận mật khẩu..."
              disabled={isPending}
              className="w-full rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500"
            />
          </div>
        )}

        <TurnstileWidget
          onTokenChange={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        {statusMsg && (
          <p
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700"
          >
            {statusMsg}
          </p>
        )}

        {errorMsg && (
          <p role="alert" className="text-[11px] text-rose-700">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid,#193CB8)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          {isPending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Đang xử lý...</span>
            </>
          ) : tab === "login" ? (
            <>
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đăng nhập &amp; Tiếp tục</span>
            </>
          ) : (
            <>
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tạo tài khoản &amp; Tiếp tục</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
