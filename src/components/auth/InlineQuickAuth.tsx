"use client";

import { KeyRound, Loader2, LogIn, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import {
  inlineLoginAction,
  inlineRegisterAction,
} from "@/app/(auth)/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";

export interface InlineQuickAuthProps {
  onAuthenticated: () => void | Promise<void>;
  compactTitle?: string;
}

export function InlineQuickAuth({
  onAuthenticated,
  compactTitle = "Đăng nhập / Đăng ký 5 giây để thanh toán ngay",
}: InlineQuickAuthProps) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    startTransition(async () => {
      if (tab === "login") {
        const res = await inlineLoginAction({
          username: username.trim(),
          password,
          turnstileToken,
        });
        if (!res.ok) {
          setErrorMsg(res.message ?? "Đăng nhập thất bại.");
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
        fullName: fullName.trim() || undefined,
        password,
        confirmPassword,
        turnstileToken,
      });
      if (!res.ok) {
        setErrorMsg(res.message ?? "Đăng ký tài khoản thất bại.");
        return;
      }
      if (res.requiresManualLogin) {
        setTab("login");
        setPassword("");
        setConfirmPassword("");
        setStatusMsg(
          res.message ?? "Tạo tài khoản thành công! Vui lòng đăng nhập."
        );
        return;
      }
      await onAuthenticated();
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--bg-primary)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-200">
          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>{compactTitle}</span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] p-1">
        <button
          type="button"
          onClick={() => {
            setTab("login");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
            tab === "login"
              ? "bg-[var(--accent-primary)] text-white"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đăng nhập</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("register");
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
            tab === "register"
              ? "bg-[var(--accent-primary)] text-white"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tạo tài khoản</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-300">
            Tên đăng nhập
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={32}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="vd: gamer_hloi"
            disabled={isPending}
            className="w-full rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
        </div>

        {tab === "register" && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">
              Tên hiển thị (không bắt buộc)
            </label>
            <input
              type="text"
              maxLength={80}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Tên của bạn..."
              disabled={isPending}
              className="w-full rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-300">
            Mật khẩu
          </label>
          <input
            type="password"
            required
            minLength={tab === "register" ? 8 : 6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              tab === "register" ? "Tối thiểu 8 ký tự..." : "Nhập mật khẩu..."
            }
            disabled={isPending}
            className="w-full rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
        </div>

        {tab === "register" && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">
              Nhập lại mật khẩu
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Xác nhận mật khẩu..."
              disabled={isPending}
              className="w-full rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </div>
        )}

        <TurnstileWidget onTokenChange={setTurnstileToken} />

        {statusMsg && (
          <p
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200"
          >
            {statusMsg}
          </p>
        )}

        {errorMsg && (
          <p role="alert" className="text-[11px] text-rose-300">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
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
