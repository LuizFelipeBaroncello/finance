import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { todayInAppTz } from "@/lib/dates";
import { sendBillNotices } from "@/lib/push/send-bill-notices";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Chamada uma vez por dia pela Vercel (vercel.json), que manda o CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET não definida" }, { status: 503 });
  if (!timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json({ error: "Chaves VAPID não definidas" }, { status: 503 });
  }
  try {
    const result = await sendBillNotices(createAdminClient(), { publicKey, privateKey, subject }, todayInAppTz());
    return NextResponse.json(result);
  } catch (err) {
    console.error("[aviso de conta]", err);
    return NextResponse.json({ error: "Falha ao enviar os avisos" }, { status: 500 });
  }
}
