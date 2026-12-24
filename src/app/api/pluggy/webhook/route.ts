import { NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPluggyClient } from "@/lib/pluggy/client";
import { verifyPluggySignature } from "@/lib/pluggy/signature";
import { errorMessage } from "@/lib/pluggy/staging";
import {
  parseEvent,
  processEvent,
  recordEvent,
  retryPendingEvents,
} from "@/lib/pluggy/webhook";

export const maxDuration = 300;

// O Pluggy espera 2XX em até 10s. 5XX é reenviado; 400 e 401 não.
export async function POST(req: Request) {
  const secret = process.env.PLUGGY_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[pluggy webhook] PLUGGY_WEBHOOK_SECRET não definida");
    return NextResponse.json({ error: "Webhook não configurado" }, { status: 503 });
  }

  const rawBody = Buffer.from(await req.arrayBuffer());
  if (!verifyPluggySignature(rawBody, req.headers.get("x-pluggy-signature"), secret)) {
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }

  const event = parseEvent(rawBody.toString("utf8"));
  if (!event) {
    return NextResponse.json({ error: "Evento inválido" }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const pluggy = getPluggyClient();
    const isNew = await recordEvent(admin, event);
    after(async () => {
      if (isNew) await processEvent(admin, pluggy, event);
      await retryPendingEvents(admin, pluggy);
    });
  } catch (err) {
    console.error("[pluggy webhook]", event.eventId, errorMessage(err));
    return NextResponse.json({ error: "Falha ao registrar evento" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
