"use client";

import { Check, Heart, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  toggleSavedProduct,
  useSavedProducts,
  type SavedProductItem,
} from "@/lib/store/wishlist";

interface SaveProductButtonProps {
  product: Omit<SavedProductItem, "savedAt">;
  variant?: "icon" | "pill";
}

export function SaveProductButton({
  product,
  variant = "icon",
}: SaveProductButtonProps) {
  const savedItems = useSavedProducts();
  const isSaved = savedItems.some((item) => item.slug === product.slug);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleSavedProduct(product);
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={isSaved}
        aria-label={isSaved ? "Bỏ lưu sản phẩm yêu thích" : "Lưu sản phẩm yêu thích"}
        className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
          isSaved
            ? "border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
            : "border-white/10 bg-[var(--bg-secondary)] text-slate-200 hover:border-white/25 hover:text-white"
        }`}
      >
        <Heart
          className={`h-3.5 w-3.5 ${isSaved ? "fill-rose-400 text-rose-400" : ""}`}
          aria-hidden="true"
        />
        <span>{isSaved ? "Đã lưu" : "Lưu yêu thích"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isSaved}
      aria-label={
        isSaved ? `Bỏ lưu ${product.name}` : `Lưu ${product.name} vào yêu thích`
      }
      title={isSaved ? "Bỏ khỏi danh sách đã lưu" : "Lưu xem sau"}
      className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border backdrop-blur-sm transition-colors sm:h-9 sm:w-9 ${
        isSaved
          ? "border-rose-400/50 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
          : "border-white/15 bg-[var(--bg-primary)]/85 text-zinc-300 hover:border-white/30 hover:text-white"
      }`}
    >
      <Heart
        className={`h-3.5 w-3.5 ${isSaved ? "fill-rose-400 text-rose-400" : ""}`}
        aria-hidden="true"
      />
    </button>
  );
}

interface CopyProductLinkButtonProps {
  productName: string;
}

export function CopyProductLinkButton({
  productName,
}: CopyProductLinkButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = () => {
    if (typeof window === "undefined") return;
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Sao chép liên kết chia sẻ ${productName}`}
      className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-secondary)] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span className="text-emerald-300">Đã chép link</span>
        </>
      ) : (
        <>
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Chia sẻ</span>
        </>
      )}
    </button>
  );
}
