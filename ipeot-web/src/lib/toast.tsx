import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cx } from "./format";

type Tone = "info" | "success" | "warning" | "critical";
type Toast = { id: number; title: string; detail?: string; tone: Tone };

const ToastContext = createContext<{ push: (title: string, detail?: string, tone?: Tone) => void }>({
  push: () => {},
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((title: string, detail?: string, tone: Tone = "info") => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, title, detail, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3600);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[80] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cx(
              "pop rounded-xl border px-4 py-3 shadow-pop",
              item.tone === "critical" && "border-red/40 bg-red-soft text-red-ink",
              item.tone === "warning" && "border-amber/40 bg-amber-soft text-amber-ink",
              item.tone === "success" && "border-green/40 bg-green-soft text-green-ink",
              item.tone === "info" && "border-line bg-surface text-ink",
            )}
            role="status"
          >
            <p className="text-sm font-semibold">{item.title}</p>
            {item.detail ? <p className="mt-0.5 text-xs opacity-80">{item.detail}</p> : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
