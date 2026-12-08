// Crea el cobro de un pedido en Mercado Pago y devuelve la dirección de pago.
// Secretos: MP_ACCESS_TOKEN, SITE_URL. "Verify JWT" apagado (la clave del pedido autoriza).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SITE_URL = Deno.env.get("SITE_URL")!;
const cors = {
  "Access-Control-Allow-Origin": new URL(SITE_URL).origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const mpDate = (ms: number) => new Date(ms).toISOString().replace("Z", "+00:00");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Método no permitido." }, 405);

  const { clave } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/i.test(clave ?? "")) return reply({ error: "Pedido no válido." }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: order, error } = await db.from("orders")
    .select("id, folio, total, estado, pago, pago_estado, created_at").eq("clave", clave).maybeSingle();
  if (error) {
    console.error(error);
    return reply({ error: "No se pudo consultar el pedido." }, 500);
  }
  if (!order) return reply({ error: "No encontramos ese pedido." }, 404);

  const limit = Date.parse(order.created_at) + 30 * 60_000;
  if (order.pago !== "Mercado Pago") return reply({ error: "Este pedido se paga en tienda." }, 409);
  if (order.pago_estado === "pagado") return reply({ error: "Este pedido ya está pagado." }, 409);
  if (order.estado !== "pendiente" || Date.now() > limit) {
    return reply({ error: "El tiempo para pagar venció. Haz el pedido de nuevo." }, 409);
  }

  const back = (result: string) => {
    const u = new URL(SITE_URL);
    u.searchParams.set("pago", result);
    u.searchParams.set("clave", clave);
    return u.toString();
  };
  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ title: `Pedido ${order.folio}`, quantity: 1, currency_id: "MXN", unit_price: Number(order.total) }],
      external_reference: String(order.id),
      back_urls: { success: back("ok"), failure: back("error"), pending: back("pendiente") },
      auto_return: "approved",
      notification_url: `${url}/functions/v1/mp-webhook`,
      expires: true,
      expiration_date_to: mpDate(limit),
      // Aprobado o rechazado al momento: OXXO y cajero tardan más que el apartado.
      binary_mode: true,
      payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }] },
    }),
  });
  const pref = await res.json().catch(() => ({}));
  if (!res.ok || !pref.init_point) {
    console.error("Mercado Pago", res.status, pref);
    return reply({ error: "Mercado Pago no respondió. Intenta de nuevo." }, 502);
  }
  await db.from("orders").update({ mp_preference: pref.id }).eq("id", order.id);
  return reply({ init_point: pref.init_point });
});
