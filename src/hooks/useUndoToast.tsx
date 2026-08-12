"use client";

import { useCallback, useRef, useState } from "react";

const GRACE_PERIOD_MS = 5000;

export function useUndoToast() {
  const [message, setMessage] = useState<string | null>(null);
  const undoRef = useRef<(() => void) | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showUndo = useCallback((text: string, onUndo: () => void) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    undoRef.current = onUndo;
    setMessage(text);
    timeoutRef.current = setTimeout(() => setMessage(null), GRACE_PERIOD_MS);
  }, []);

  const toast = message ? (
    <div className="fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-full bg-foreground px-5 py-3 text-sm text-background shadow-lg sm:bottom-8">
      <span>{message}</span>
      <button
        className="font-semibold text-accent"
        onClick={() => {
          undoRef.current?.();
          setMessage(null);
          if (timeoutRef.current) clearTimeout(timeoutRef.current);
        }}
      >
        Rückgängig
      </button>
    </div>
  ) : null;

  return { toast, showUndo };
}
