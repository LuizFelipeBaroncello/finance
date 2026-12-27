"use client";

import { useSyncExternalStore } from "react";
import { todayInAppTz } from "@/lib/dates";

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onChange);
  };
}

const now = () => todayInAppTz();

/** Hoje, e vira sozinho: o app instalado passa dias aberto sem recarregar. */
export const useToday = () => useSyncExternalStore(subscribe, now, now);
