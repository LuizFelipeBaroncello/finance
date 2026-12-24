"use client";

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { db } from "./db";

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Mostra o que está em cache na hora e revalida por trás.
            staleTime: 60_000,
            gcTime: 30 * 60_000,
            retry: 1,
          },
        },
      }),
  );

  useEffect(() => {
    const { data } = db().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        client.clear();
        window.location.assign("/login?next=/new");
      }
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
