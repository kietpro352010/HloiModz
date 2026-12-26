"use client";

import { resolveVietQrBankId } from "@/lib/payments/vietqr";

const NAPAS_BANK_BIN_BY_CODE: Record<string, string> = {
  VCB: "970436",
  MB: "970422",
  TCB: "970407",
  ACB: "970416",
  BIDV: "970418",
  ICB: "970415",
  VPB: "970432",
  TPB: "970423",
  STB: "970403",
  VIB: "970441",
  HDB: "970437",
  SHB: "970443",
  MSB: "970426",
  OCB: "970448",
  VBA: "970405",
  EIB: "970431",
  LPB: "970449",
  SEAB: "970440",
  CAKE: "546034",
  TIMO: "963388",
  NAB: "970428",
  BAB: "970409",
  PVCB: "970412",
  VCCB: "970454",
  NCB: "970419",
  KLB: "970452",
  WVN: "970457",
};

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${tag}${len}${value}`;
}

function computeCrc16CcittFalse(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function toAsciiClean(input: string, maxLen: number): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (ch) => (ch === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 _.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Builds an official NAPAS 247 VietQR EMVCo payload string so banking apps
 * ("Quét từ Thư viện ảnh") recognize bank, account, amount, and transfer note
 * even if external QR image CDNs are offline or CORS-restricted.
 */
export function buildNapasVietQrEmvPayload(input: {
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber: string;
  amount: number;
  transferNote: string;
}): string | null {
  const resolvedCode = resolveVietQrBankId(input.bankCode, input.bankName);
  const bin = resolvedCode ? NAPAS_BANK_BIN_BY_CODE[resolvedCode] : undefined;
  const cleanAccount = input.accountNumber
    .replace(/[\s-]+/g, "")
    .trim()
    .toUpperCase();
  if (!bin || !/^[A-Za-z0-9]{4,30}$/.test(cleanAccount)) {
    return null;
  }

  const safeAmount = Math.max(0, Math.round(input.amount));
  const cleanNote = toAsciiClean(input.transferNote, 25);

  const beneficiaryOrg = tlv("00", bin) + tlv("01", cleanAccount);
  const consumerAccountInfo =
    tlv("00", "A000000727") +
    tlv("01", beneficiaryOrg) +
    tlv("02", "QRIBFTTA");

  let body =
    tlv("00", "01") +
    tlv("01", safeAmount > 0 ? "12" : "11") +
    tlv("38", consumerAccountInfo) +
    tlv("53", "704");

  if (safeAmount > 0) {
    body += tlv("54", String(safeAmount));
  }

  body += tlv("58", "VN");

  if (cleanNote) {
    body += tlv("62", tlv("08", cleanNote));
  }

  const withCrcHeader = `${body}6304`;
  return `${withCrcHeader}${computeCrc16CcittFalse(withCrcHeader)}`;
}

export interface VietQrReceiptCardOptions {
  storeName?: string;
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber: string;
  accountHolder?: string | null;
  amount: number;
  transferCode: string;
  expiresAt?: string | null;
  qrImageUrl?: string | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadCorsImage(url: string, timeoutMs = 3200): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.crossOrigin = "anonymous";
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = url;
  });
}

function formatVnExpiry(iso: string | null | undefined): string {
  if (!iso) return "Trong phiên giao dịch hiện tại";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Trong phiên giao dịch hiện tại";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toLocaleString("vi-VN");
  }
}

export async function downloadVietQrReceiptPng(
  options: VietQrReceiptCardOptions
): Promise<boolean> {
  if (typeof document === "undefined") return false;

  const width = 720;
  const height = 1020;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  const renderCardWithoutExternalImg = async (
    externalQrImg: HTMLImageElement | null
  ): Promise<void> => {
    // Background
    ctx.fillStyle = "#09090B";
    ctx.fillRect(0, 0, width, height);

    // Outer card surface
    drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 28);
    ctx.fillStyle = "#121217";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
    ctx.stroke();

    // Header badge
    ctx.fillStyle = "#A7F3D0";
    ctx.font = "700 18px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      (options.storeName?.trim() || "Shop ZeroxHL").toUpperCase(),
      width / 2,
      82
    );

    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 28px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("THẺ QUÉT VIETQR TỰ ĐỘNG", width / 2, 122);

    ctx.fillStyle = "#A1A1AA";
    ctx.font = "500 16px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(
      "Mở App Ngân hàng → Quét QR → Chọn ảnh này từ Thư viện",
      width / 2,
      154
    );

    // White QR container
    const qrBoxSize = 380;
    const qrBoxX = (width - qrBoxSize) / 2;
    const qrBoxY = 182;
    drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 24);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();

    let drewQr = false;
    if (externalQrImg) {
      ctx.drawImage(
        externalQrImg,
        qrBoxX + 18,
        qrBoxY + 18,
        qrBoxSize - 36,
        qrBoxSize - 36
      );
      drewQr = true;
    }

    if (!drewQr) {
      const emvPayload =
        buildNapasVietQrEmvPayload({
          bankCode: options.bankCode,
          bankName: options.bankName,
          accountNumber: options.accountNumber,
          amount: options.amount,
          transferNote: options.transferCode,
        }) ||
        options.qrImageUrl ||
        options.transferCode;

      const qrcodeModule = await import("qrcode");
      const qrCodeApi = qrcodeModule.default ?? qrcodeModule;
      const qrCanvas = document.createElement("canvas");
      await qrCodeApi.toCanvas(qrCanvas, emvPayload, {
        width: qrBoxSize - 36,
        margin: 1,
        errorCorrectionLevel: "M",
        color: {
          dark: "#09090B",
          light: "#FFFFFF",
        },
      });
      ctx.drawImage(qrCanvas, qrBoxX + 18, qrBoxY + 18);
    }

    // Details panel
    const panelX = 64;
    const panelY = 590;
    const panelW = width - 128;
    const panelH = 310;
    drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 20);
    ctx.fillStyle = "#09090B";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    const rows: Array<{ label: string; value: string; accent?: string }> = [
      {
        label: "Ngân hàng",
        value:
          (options.bankName || options.bankCode || "VietQR 24/7").slice(0, 36),
      },
      {
        label: "Chủ tài khoản",
        value: (options.accountHolder || "Chính chủ cửa hàng").slice(0, 36),
      },
      {
        label: "Số tài khoản",
        value: options.accountNumber || "Xem trên QR",
      },
      {
        label: "Số tiền chính xác",
        value: `${Math.round(options.amount).toLocaleString("vi-VN")} ₫`,
        accent: "#34D399",
      },
      {
        label: "Nội dung CK (bắt buộc)",
        value: options.transferCode,
        accent: "#6EE7B7",
      },
      {
        label: "Hiệu lực mã QR",
        value: formatVnExpiry(options.expiresAt),
      },
    ];

    let rowY = panelY + 44;
    for (const row of rows) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#A1A1AA";
      ctx.font = "500 17px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText(row.label, panelX + 24, rowY);

      ctx.textAlign = "right";
      ctx.fillStyle = row.accent || "#FAFAFA";
      ctx.font = row.accent
        ? "700 20px ui-monospace, SFMono-Regular, Consolas, monospace"
        : "600 18px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText(row.value, panelX + panelW - 24, rowY);
      rowY += 46;
    }

    // Footer warning
    ctx.textAlign = "center";
    ctx.fillStyle = "#FCD34D";
    ctx.font = "600 15px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(
      "Lưu ý: Giữ nguyên Số tiền & Nội dung HLM... • Mỗi mã chỉ chuyển 1 lần duy nhất",
      width / 2,
      944
    );
  };

  let externalImg: HTMLImageElement | null = null;
  const preferLocalEmv = Boolean(
    buildNapasVietQrEmvPayload({
      bankCode: options.bankCode,
      bankName: options.bankName,
      accountNumber: options.accountNumber,
      amount: options.amount,
      transferNote: options.transferCode,
    })
  );

  if (!preferLocalEmv && options.qrImageUrl) {
    externalImg = await loadCorsImage(options.qrImageUrl);
  }

  await renderCardWithoutExternalImg(externalImg);

  let blob: Blob | null = await new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), "image/png");
    } catch {
      resolve(null);
    }
  });

  // Fallback if external image tainted the canvas
  if (!blob && externalImg) {
    await renderCardWithoutExternalImg(null);
    blob = await new Promise((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), "image/png");
      } catch {
        resolve(null);
      }
    });
  }

  if (!blob) return false;

  const safeCode = options.transferCode.replace(/[^A-Za-z0-9_-]/g, "") || "QR";
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `VietQR-${safeCode}.png`;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
  }
}
