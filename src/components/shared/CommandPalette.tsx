"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
} from "react";

interface PaletteAuthSnapshot {
  isAuthenticated: boolean;
  isStaff: boolean;
}

const DEFAULT_PALETTE_AUTH: PaletteAuthSnapshot = {
  isAuthenticated: false,
  isStaff: false,
};

let paletteAuthSnapshot: PaletteAuthSnapshot = DEFAULT_PALETTE_AUTH;
const paletteAuthListeners = new Set<() => void>();

function subscribePaletteAuth(listener: () => void): () => void {
  paletteAuthListeners.add(listener);
  return () => {
    paletteAuthListeners.delete(listener);
  };
}

function getPaletteAuthSnapshot(): PaletteAuthSnapshot {
  return paletteAuthSnapshot;
}

function getPaletteAuthServerSnapshot(): PaletteAuthSnapshot {
  return DEFAULT_PALETTE_AUTH;
}

export function usePaletteAuth(): PaletteAuthSnapshot {
  return useSyncExternalStore(
    subscribePaletteAuth,
    getPaletteAuthSnapshot,
    getPaletteAuthServerSnapshot
  );
}

export function CommandPaletteAuthSync({
  isAuthenticated,
  isStaff,
}: {
  isAuthenticated: boolean;
  isStaff: boolean;
}) {
  useEffect(() => {
    if (
      paletteAuthSnapshot.isAuthenticated === isAuthenticated &&
      paletteAuthSnapshot.isStaff === isStaff
    ) {
      return;
    }
    paletteAuthSnapshot = { isAuthenticated, isStaff };
    for (const listener of paletteAuthListeners) {
      listener();
    }
  }, [isAuthenticated, isStaff]);

  return null;
}

export interface CommandPaletteProps {
  storeName: string;
  isAuthenticated?: boolean;
  isStaff?: boolean;
}

const loadCommandPaletteDialog = () => import("./CommandPaletteDialog");

const LazyCommandPaletteDialog = dynamic(loadCommandPaletteDialog, {
  ssr: false,
});

export function CommandPalette({
  storeName,
  isAuthenticated = false,
  isStaff = false,
}: CommandPaletteProps) {
  const syncedAuth = useSyncExternalStore(
    subscribePaletteAuth,
    getPaletteAuthSnapshot,
    getPaletteAuthServerSnapshot
  );
  const effectiveAuthenticated = isAuthenticated || syncedAuth.isAuthenticated;
  const effectiveStaff = isStaff || syncedAuth.isStaff;

  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();

  const [shouldLoadDialog, setShouldLoadDialog] = useState(false);
  const [openState, setOpenState] = useState<{
    open: boolean;
    focusSavedOnOpen: boolean;
    openSeq: number;
  }>({
    open: false,
    focusSavedOnOpen: false,
    openSeq: 0,
  });

  const handleRequestClose = useCallback(() => {
    setOpenState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  const triggerOpen = useCallback((section?: "saved") => {
    void loadCommandPaletteDialog();
    setShouldLoadDialog(true);
    setOpenState((prev) => ({
      open: true,
      focusSavedOnOpen: section === "saved",
      openSeq: prev.openSeq + 1,
    }));
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const mountedOpen = document.querySelector(
          'dialog[data-command-palette="true"][open]'
        );
        if (mountedOpen) {
          handleRequestClose();
        } else {
          triggerOpen();
        }
      }
    };

    const handleCustomOpen = (event: Event) => {
      const custom = event as CustomEvent<{ section?: "saved" }>;
      triggerOpen(custom.detail?.section);
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("hloi:open-command-palette", handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("hloi:open-command-palette", handleCustomOpen);
    };
  }, [handleRequestClose, triggerOpen]);

  if (shouldLoadDialog) {
    return (
      <LazyCommandPaletteDialog
        storeName={storeName}
        isAuthenticated={effectiveAuthenticated}
        isStaff={effectiveStaff}
        open={openState.open}
        focusSavedOnOpen={openState.focusSavedOnOpen}
        openSeq={openState.openSeq}
        onRequestClose={handleRequestClose}
      />
    );
  }

  return (
    <dialog
      aria-labelledby={titleId}
      className="m-auto w-[calc(100vw-2rem)] max-w-xl rounded-2xl border border-white/15 bg-[var(--bg-secondary)] p-0 text-[var(--text-primary)]"
    >
      <div className="flex flex-col">
        <div className="border-b border-white/10 px-4 py-3">
          <h2
            id={titleId}
            className="text-xs font-semibold uppercase tracking-wider text-slate-400"
          >
            Tìm kiếm nhanh · {storeName}
          </h2>
        </div>
        <div className="border-b border-white/10 p-3">
          <label htmlFor={inputId} className="visually-hidden">
            Nhập từ khóa tìm License Key hoặc lối tắt
          </label>
          <input
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={listboxId}
            readOnly
            defaultValue=""
            placeholder="Tìm License Key, nhập mã đơn #HLOI-... hoặc chọn lối tắt..."
            className="w-full rounded-xl border border-white/10 bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
        </div>
        <div
          id={listboxId}
          role="listbox"
          aria-label="Gợi ý tìm kiếm nhanh và lối tắt"
          className="p-3"
        >
          <ul role="presentation" className="space-y-1">
            <li role="presentation">
              <button
                type="button"
                role="option"
                aria-selected="false"
                className="w-full rounded-xl px-3 py-2 text-left text-sm text-[var(--text-primary)]"
              >
                Cửa hàng License Key
              </button>
            </li>
          </ul>
        </div>
      </div>
    </dialog>
  );
}
