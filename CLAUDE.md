# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Static order site for a Bimbo expendio (Mexican bread shop). `index.html` (store) and `admin.html` (admin panel), both with inline CSS + JS, no framework, no build. Data lives in Supabase (`supabase-js` from jsDelivr). Pickup in store only; the customer pays online (Mercado Pago Checkout Pro) or on pickup. Submitting creates the order in the database (decrementing stock), then redirects to pay or shows the folio; a prefilled `wa.me` link is offered. UI text is Spanish (es-MX); keep it that way.

## Running / deploying

- Run locally: open `index.html` in a browser, or serve the folder (e.g. `python -m http.server`) so `assets/logo.png` resolves.
- Deploy: GitHub Pages from `main`, root folder (`.nojekyll` present). Pushing to `main` publishes in 1–2 min. The owner often edits `index.html` directly in the GitHub web editor.

## Architecture

- `config.js`: `window.SUPABASE={url,anonKey}` (public key only). Empty = store shows "catálogo no disponible".
- `icons.js`: `window.ICONS` + `window.svg(key)`, shared by both pages; unknown key falls back to `loaf`.
- `supabase/schema.sql` (re-runnable) holds tables, RLS and all write logic; `supabase/seed.sql` loads initial inventory only into an empty table. Apply by pasting into the Supabase SQL Editor.
  - Admin = row in `public.admins` (`is_admin()`), not merely authenticated.
  - Anon can only read active products and call `create_order`, which locks rows, validates stock, prices server-side, is idempotent by `cliente.clave`, and raises Spanish messages (code `P0001`) shown to the customer.
  - Order state changes only through `cancel_order` (restores stock) / `deliver_order` / `expire_unpaid` (pg_cron, unpaid online orders after 30 min); restocking through `add_stock`.
  - `orders.pago` is `Mercado Pago` or `En tienda`; online-payment rules apply only to the former.
  - `orders.pago_estado` (`pendiente|pagado|reembolsar`) is set by `mark_paid` (service role only). The customer reads it with `order_status(clave)`.
- Digital ticket: `index.html?ticket=<clave>`, rendered from `order_status` (anyone with the link can see it; phone shows last 4 digits only). Linked from the store's WhatsApp message and from `admin.html`.
- `ticket.js` (shared, like `icons.js`): `ticketCanvas` is the only ticket design (the ticket page shows that canvas and `ticketPdf` embeds it); `ticketLines`/`ticketText` is the plain receipt the store sends by WhatsApp. Its `SHOP` repeats `CONFIG`. Bump `?v=` on its `<script>` tags when it changes.
- Customers can `cancel_my_order(clave)` (unpaid only, restores stock) and `switch_to_store(clave)` (online → pay in store). Anyone holding the ticket link can cancel.
- Signed-in buyers get name/phone/photo from `perfiles` (written only by `create_order` and `save_profile`); guests type them. Photos: public Storage bucket `avatares`, one `<uid>/foto.jpg` per user, resized to 256 px in the browser.
- New-order alerts in `admin.html`: Realtime on `orders` (publication added in `schema.sql`) plus a 60 s poll; only while the panel is open.
- Buyer accounts are optional (Google/Facebook or email+password via Supabase Auth; email needs custom SMTP, see README, and is hidden while `CONFIG.registroCorreo` is false); guest checkout must keep working. `create_order` stores `auth.uid()` in `orders.user_id`; RLS lets buyers read only their own orders. The store client uses `storageKey:"expendio-cliente-auth"` so it never shares a session with `admin.html`. The "Entrar" button shows only if a sign-in method is enabled in Supabase. `privacidad.html` is the privacy notice (repeats shop name/address/WhatsApp from `CONFIG`).
- `supabase/functions/`: `mp-checkout` (creates the preference) and `mp-webhook` (verifies signature, re-reads the payment from MP, calls `mark_paid`). Both with Verify JWT off. Secrets live only in Supabase: `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SITE_URL`.
- Product photos: `products.imagen_url/_fuente/_revision/_nota`; the store shows the icon when the URL is empty, fails to load, or `imagen_revision` is true (approved in `admin.html`). `supabase/imagenes.sql` (run after `schema.sql`) matches by nombre+marca+medida and only fills products without a photo.
- Duplicated business rules, change together: promo price formula (`lineTotal` in `index.html` and `create_order`); the 30-min hold (`expire_unpaid`, `mp-checkout`, store texts).
- `index.html`: `CONFIG` at top of `<script>`; `loadProducts()` maps DB rows to `{id,n,b,c,m,p,pc,pp,s,i,col,img}` and clamps the cart to stock. Script wrapped in `{ ... }`; the Supabase client is `sb` (`#db` is an element id).
- `horario` is positional: index 0 = Mon–Fri, 1 = Sat, 2 = Sun. `todayHours()` and `slots()` depend on that order.
- Rendering via `innerHTML`; DB/user/config strings must go through `esc()` (admin shows customer-supplied text).
- `<style>`: tokens on `:root` with `light-dark()`; breakpoints 860px and 600px in the store (`.cats` sticky offset must match top bar height).
- Cart in `localStorage` key `expendio-cart`; last customer data in `expendio-cart-cliente`; order awaiting payment in `expendio-cart-pago`.

## Notes

- `assets/logo.png` is the shop logo (256×256, transparent background); the `<img>` removes itself on error and only the name shows.
- `CONFIG` WhatsApp/address/map are the real shop data.
- Footer disclaimer about Bimbo trademarks should stay.
