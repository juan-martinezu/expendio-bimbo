// Aviso de Mercado Pago: confirma el pago consultándolo en su API y marca el pedido.
// Secretos: MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET. "Verify JWT" apagado (se valida la firma).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

async function validSignature(req: Request, dataId: string): Promise<boolean> {
  const parts = Object.fromEntries(
    (req.headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=")),
  );
  if (!parts.ts || !/^[0-9a-f]{64}$/i.test(parts.v1 ?? "")) return false;
  const requestId = req.headers.get("x-request-id");
  const manifest = `id:${dataId.toLowerCase()};` + (requestId ? `request-id:${requestId};` : "") + `ts:${parts.ts};`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(Deno.env.get("MP_WEBHOOK_SECRET")!), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  const signature = Uint8Array.from(parts.v1.match(/../g)!, (h: string) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", key, signature, enc.encode(manifest));
}

Deno.serve(async (req) => {
  const query = new URL(req.url).searchParams;
  const id = query.get("data.id");
  // Avisos de otro formato u otro tema (p. ej. merchant_order) se ignoran.
  if (!id) return new Response("ignorado");
  if (!await validSignature(req, id)) {
    console.error("Firma no válida", id);
    return new Response("firma no válida", { status: 401 });
  }
  if (query.get("type") !== "payment" || !/^\d+$/.test(id)) return new Response("ignorado");

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}` },
  });
  // Con error, Mercado Pago vuelve a avisar más tarde.
  if (!res.ok) {
    console.error("Mercado Pago", res.status, id);
    return new Response("sin respuesta", { status: 502 });
  }
  const pay = await res.json();
  if (pay.status !== "approved" || pay.currency_id !== "MXN" || !/^\d+$/.test(pay.external_reference ?? "")) {
    return new Response("sin cambios");
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await db.rpc("mark_paid", {
    p_order: Number(pay.external_reference),
    p_payment: String(pay.id),
    p_amount: pay.transaction_amount,
  });
  if (error) {
    console.error(error);
    return new Response("error", { status: 500 });
  }
  // pago_doble / monto_distinto requieren revisión manual en Mercado Pago.
  if (data !== "ok" && data !== "repetido") console.error("Revisar pago", id, data);
  return new Response(data);
});
