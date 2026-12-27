"use client";

import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  SearchCheck,
  UserRound,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export interface RobloxVerifiedProfile {
  id: number;
  username: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  avatarUrl: string | null;
  avatarDataUrl?: string | null;
}

export interface RobloxUsernameVerifyCardProps {
  username: string;
  disabled?: boolean;
  onApplyCanonicalUsername?: (canonicalUsername: string) => void;
  onProfileVerified?: (profile: RobloxVerifiedProfile | null) => void;
}

const CLIENT_USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/;

export function RobloxUsernameVerifyCard({
  username,
  disabled = false,
  onApplyCanonicalUsername,
  onProfileVerified,
}: RobloxUsernameVerifyCardProps) {
  const firstLine = username.split(/\r?\n/, 1)[0]?.trim().replace(/^@+/, "") ?? "";
  const [status, setStatus] = useState<
    "idle" | "loading" | "found" | "not_found" | "transient" | "invalid"
  >("idle");
  const [verifiedFor, setVerifiedFor] = useState("");
  const [profile, setProfile] = useState<RobloxVerifiedProfile | null>(null);
  const [avatarFailedForId, setAvatarFailedForId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Derive live status so editing the username clears stale lookup results without cascading effects
  const isStale = firstLine.toLowerCase() !== verifiedFor.toLowerCase();
  const effectiveStatus = isStale ? "idle" : status;
  const effectiveProfile = isStale ? null : profile;
  const effectiveMessage = isStale ? null : message;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleLookup = async () => {
    if (disabled || effectiveStatus === "loading") return;
    if (!CLIENT_USERNAME_REGEX.test(firstLine)) {
      setVerifiedFor(firstLine);
      setProfile(null);
      setStatus("invalid");
      setMessage(
        "Tên đăng nhập Roblox hợp lệ gồm 3–20 ký tự chữ, số hoặc dấu gạch dưới (_)."
      );
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("loading");
    setVerifiedFor(firstLine);
    setProfile(null);
    setAvatarFailedForId(null);
    setMessage(null);

    try {
      const res = await fetch("/api/roblox/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: firstLine }),
        signal: controller.signal,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        found?: boolean;
        transient?: boolean;
        error?: string;
        user?: RobloxVerifiedProfile;
      };

      if (controller.signal.aborted) return;

      if (json.ok && json.user) {
        setProfile(json.user);
        setStatus("found");
        setMessage(null);
        onProfileVerified?.(json.user);
        return;
      }

      onProfileVerified?.(null);

      if (json.transient || res.status === 429 || res.status >= 500) {
        setStatus("transient");
        setMessage(
          json.error ||
            "Máy chủ Roblox đang phản hồi chậm — bạn vẫn có thể đặt đơn bình thường."
        );
        return;
      }

      setStatus("not_found");
      setMessage(
        json.error ||
          "Không tìm thấy tài khoản Roblox này. Hãy kiểm tra lại Tên đăng nhập (Username)."
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setStatus("transient");
      setMessage(
        "Không thể kiểm tra Roblox lúc này — bạn vẫn có thể tự kiểm tra tên và đặt đơn."
      );
    }
  };

  const canCheck = !disabled && firstLine.length >= 3 && effectiveStatus !== "loading";
  const hasCasingDiff =
    effectiveStatus === "found" &&
    effectiveProfile !== null &&
    effectiveProfile.username !== firstLine &&
    Boolean(onApplyCanonicalUsername);

  return (
    <div
      data-testid="roblox-username-verify-box"
      className="mt-1.5 space-y-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="roblox-username-verify-btn"
          disabled={!canCheck}
          onClick={() => void handleLookup()}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
        >
          {effectiveStatus === "loading" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {effectiveStatus === "loading"
              ? "Đang kiểm tra Roblox..."
              : "Kiểm tra nick Roblox"}
          </span>
        </button>

        {effectiveStatus === "idle" && (
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Hiện Avatar thật để tránh giao nhầm
          </span>
        )}
      </div>

      {effectiveStatus === "found" && effectiveProfile && (
        <div
          role="status"
          data-testid="roblox-username-verify-result"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-2 text-xs dark:border-emerald-500/35 dark:bg-emerald-500/15"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {(() => {
              const avatarSrc =
                effectiveProfile.avatarDataUrl || effectiveProfile.avatarUrl;
              const showAvatarImg =
                Boolean(avatarSrc) && avatarFailedForId !== effectiveProfile.id;
              return showAvatarImg && avatarSrc ? (
                <Image
                  src={avatarSrc}
                  alt={`Avatar Roblox của ${effectiveProfile.username}`}
                  width={40}
                  height={40}
                  unoptimized
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailedForId(effectiveProfile.id)}
                  className="h-10 w-10 shrink-0 rounded-full border border-emerald-300 bg-white object-cover shadow-2xs dark:border-emerald-500/40 dark:bg-[#0D1321]"
                />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-300 bg-white text-emerald-700 dark:border-emerald-500/40 dark:bg-[#0D1321] dark:text-emerald-300">
                  <UserRound className="h-5 w-5" aria-hidden="true" />
                </span>
              );
            })()}
            <div className="min-w-0">
              <p className="flex items-center gap-1 truncate font-bold text-slate-900 dark:text-white">
                <span className="truncate">{effectiveProfile.displayName}</span>
                {effectiveProfile.hasVerifiedBadge && (
                  <BadgeCheck
                    className="h-3.5 w-3.5 shrink-0 text-[#1447E6] dark:text-sky-400"
                    aria-label="Tài khoản Roblox đã xác minh"
                  />
                )}
              </p>
              <p className="truncate font-mono text-[10.5px] text-emerald-800 dark:text-emerald-200">
                @{effectiveProfile.username} · ID #{effectiveProfile.id}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              <span>Đúng nick</span>
            </span>
            {hasCasingDiff && onApplyCanonicalUsername && (
              <button
                type="button"
                onClick={() => onApplyCanonicalUsername(effectiveProfile.username)}
                className="text-[10px] font-semibold text-[#1447E6] underline hover:opacity-80 dark:text-sky-300"
              >
                Điền @{effectiveProfile.username}
              </button>
            )}
          </div>
        </div>
      )}

      {(effectiveStatus === "not_found" || effectiveStatus === "invalid") && effectiveMessage && (
        <div
          role="alert"
          data-testid="roblox-username-verify-error"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] leading-snug text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <span>{effectiveMessage}</span>
        </div>
      )}

      {effectiveStatus === "transient" && effectiveMessage && (
        <div
          role="status"
          data-testid="roblox-username-verify-warning"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>{effectiveMessage}</span>
        </div>
      )}
    </div>
  );
}
