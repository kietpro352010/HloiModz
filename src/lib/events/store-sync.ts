/**
 * Unified, zero-dependency realtime synchronization bus for KetStore.
 * Synchronizes wallet balances across Desktop Header, Mobile Drawer, Member Sidebar,
 * Seller Sidebar, Deposit, Cart, and Purchase Modal — BOTH within the current tab
 * (<1ms CustomEvent) AND across open browser tabs (BroadcastChannel).
 */
export const WALLET_BALANCE_SYNC_EVENT = "hloi:wallet-balance-sync";
export const PDP_QUANTITY_CHANGE_EVENT = "hloi:pdp-quantity-change";

const SYNC_CHANNEL_NAME = "ketstore:realtime-sync:v1";

export interface WalletBalanceSyncPayload {
  balance?: number;
  bonusBalance?: number;
}

interface BroadcastSyncMessage {
  type: "wallet-balance";
  payload: WalletBalanceSyncPayload;
}

let sharedChannel: BroadcastChannel | null = null;

function getSyncChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

function normalizePayload(raw: unknown): WalletBalanceSyncPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { balance?: unknown; bonusBalance?: unknown };
  const balance =
    typeof record.balance === "number" && Number.isFinite(record.balance)
      ? record.balance
      : undefined;
  const bonusBalance =
    typeof record.bonusBalance === "number" &&
    Number.isFinite(record.bonusBalance)
      ? record.bonusBalance
      : undefined;
  if (balance === undefined && bonusBalance === undefined) return null;
  return { balance, bonusBalance };
}

export function broadcastWalletBalanceSync(
  payload: WalletBalanceSyncPayload
): void {
  if (typeof window === "undefined") return;
  const clean = normalizePayload(payload);
  if (!clean) return;

  window.dispatchEvent(
    new CustomEvent<WalletBalanceSyncPayload>(WALLET_BALANCE_SYNC_EVENT, {
      detail: clean,
    })
  );

  const channel = getSyncChannel();
  if (channel) {
    try {
      const msg: BroadcastSyncMessage = {
        type: "wallet-balance",
        payload: clean,
      };
      channel.postMessage(msg);
    } catch {
      // Non-fatal in private/restricted browser contexts
    }
  }
}

export function subscribeWalletBalanceSync(
  listener: (payload: WalletBalanceSyncPayload) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  const handleWindowEvent = (event: Event) => {
    const custom = event as CustomEvent<WalletBalanceSyncPayload>;
    const clean = normalizePayload(custom.detail);
    if (clean) listener(clean);
  };

  window.addEventListener(WALLET_BALANCE_SYNC_EVENT, handleWindowEvent);

  const channel = getSyncChannel();
  const handleChannelMessage = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<BroadcastSyncMessage> | null;
    if (data?.type !== "wallet-balance") return;
    const clean = normalizePayload(data.payload);
    if (clean) listener(clean);
  };

  channel?.addEventListener("message", handleChannelMessage);

  return () => {
    window.removeEventListener(WALLET_BALANCE_SYNC_EVENT, handleWindowEvent);
    channel?.removeEventListener("message", handleChannelMessage);
  };
}
