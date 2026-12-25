"use client";

import { Check, TriangleAlert } from "lucide-react";
import { createStore } from "./store";

type Toast = { id: number; text: string; tone: "ok" | "error" };

const store = createStore<Toast[]>([]);
let nextId = 1;

export function toast(text: string, tone: Toast["tone"] = "ok") {
  const id = nextId++;
  store.set((list) => [...list.slice(-1), { id, text, tone }]);
  window.setTimeout(
    () => store.set((list) => list.filter((t) => t.id !== id)),
    tone === "error" ? 6000 : 2400,
  );
}

export function Toasts() {
  const list = store.use();
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex flex-col items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      {list.map((t) => (
        <div
          key={t.id}
          className="n-enter flex max-w-md items-center gap-2.5 rounded-2xl bg-n-night px-4 py-3 text-[15px] text-white shadow-n-float"
        >
          {t.tone === "ok" ? (
            <Check className="size-4 shrink-0 text-[#8fe3a8]" strokeWidth={3} />
          ) : (
            <TriangleAlert className="size-4 shrink-0 text-[#ffb48a]" />
          )}
          {t.text}
        </div>
      ))}
    </div>
  );
}
