"use client";

import type { QueryClient } from "@tanstack/react-query";
import { db, must, ok } from "./db";
import { clientId } from "./queries";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/**
 * unset: o servidor não tem as chaves. install: no iPhone o aviso só existe com
 * o app na Tela de Início. blocked: a pessoa negou nas configurações.
 */
export type PushState = "unset" | "install" | "unsupported" | "blocked" | "off" | "on";

const isAppleTouch = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export async function readPushState(): Promise<PushState> {
  if (!PUBLIC_KEY) return "unset";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isAppleTouch() && !matchMedia("(display-mode: standalone)").matches ? "install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration("/new");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return "off";
  // A inscrição pode ter sido apagada no banco (outra conta entrou neste aparelho).
  const rows = await must(
    db().from("push_subscription").select("push_subscription_id").eq("endpoint", subscription.endpoint),
  );
  return rows.length > 0 ? "on" : "off";
}

function keyBytes(base64url: string) {
  const text = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

export async function enablePush(qc: QueryClient) {
  if (!PUBLIC_KEY) throw new Error("Os avisos ainda não foram configurados no servidor.");
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Sem permissão para avisar. Libere nas configurações do navegador.");
  }
  await navigator.serviceWorker.register("/sw.js", { scope: "/new", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) };
  const subscription = await registration.pushManager.subscribe(options).catch(async () => {
    // Inscrição feita com uma chave antiga impede a nova.
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    return registration.pushManager.subscribe(options);
  });
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys) throw new Error("O navegador não devolveu a inscrição.");
  await ok(
    db()
      .from("push_subscription")
      .upsert(
        { client_id: await clientId(qc), endpoint, p256dh: keys.p256dh, auth: keys.auth },
        { onConflict: "client_id,endpoint" },
      ),
  );
  await registration.showNotification("Avisos ligados", {
    body: "No dia de cada conta você recebe um aviso como este.",
    icon: "/icon-192.png",
    tag: "contas",
  });
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.getRegistration("/new");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await ok(db().from("push_subscription").delete().eq("endpoint", subscription.endpoint));
  await subscription.unsubscribe();
}
