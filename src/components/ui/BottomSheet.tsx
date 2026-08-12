"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  className?: string;
}

export function BottomSheet({ open, onClose, title, children, className }: BottomSheetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "safe-bottom relative z-10 w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-xl sm:max-w-md sm:rounded-3xl",
          className
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-border sm:hidden absolute left-1/2 -translate-x-1/2 -top-2" />
          {title ? <h2 className="text-lg font-semibold">{title}</h2> : <span />}
          <button
            onClick={onClose}
            aria-label="Schließen"
            className="rounded-full p-1.5 text-muted hover:bg-surface-muted"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
