# Expendio Bimbo · Sitio de pedidos

Sitio web estático para ver los productos disponibles y hacer pedidos para recoger en tienda, pagando en línea (Mercado Pago) o al recoger. Productos, existencias y pedidos se guardan en Supabase.

- `index.html`: tienda.
- `admin.html`: panel de administración (productos, existencias, pedidos).

## Configurar la base de datos (una sola vez)

1. Crea un proyecto gratis en [supabase.com](https://supabase.com).
2. **SQL Editor** → pega y corre `supabase/schema.sql`, después `supabase/seed.sql` (inventario inicial) y `supabase/imagenes.sql` (fotos).
3. **Authentication → Users → Add user**: tu correo y una contraseña (marca *Auto Confirm User*).
4. **Authentication → Sign In / Providers**: desactiva *Allow new users to sign up* (si vas a usar cuentas de comprador, déjalo activado y con *Confirm email* encendido; registrarse no da permiso de administrador).
5. En **SQL Editor** dale permiso de administrador a tu usuario:
   ```sql
   insert into public.admins select id from auth.users where email = 'TU_CORREO';
   ```
6. **Project Settings → API**: copia la URL del proyecto y la llave `anon` / `publishable` en `config.js`. Nunca uses la llave `service_role` / `secret`.

## Uso diario (`admin.html`)

- **Llegó mercancía**: escribe las piezas y pulsa *+ Llegó mercancía*.
- **Precio, existencia, promo** (ej. 2 piezas por $50): edita y pulsa *Guardar*.
- **Producto nuevo**: *+ Producto nuevo*. Para quitar uno de la tienda, desmarca *Visible en la tienda*.
- **Fotos**: en *Editar* pega la dirección `https` de la foto. Mientras esté marcada *Foto pendiente de revisión* (o si no carga), la tienda muestra el dibujo. Confirma la nota y desmárcala para publicarla.
- **Avisos de pedidos**: pulsa *🔔 Activar avisos* (suena una prueba). Suena y avisa cuando llega un pedido para pagar en tienda o se paga uno en línea. Solo funciona con el panel abierto: déjalo abierto en la computadora o teléfono de la tienda, con volumen, y vuelve a activarlo si recargas la página. En Android hay sonido y vibración, sin notificación del sistema.
- **Pedidos**: la existencia se aparta cuando el cliente hace el pedido. En línea: sin pago se cancela solo a los 30 min y solo se entrega si dice *Pagado*. *Paga en tienda*: cobra al entregar; no se cancela solo. *Cancelar* regresa las piezas; si estaba pagado, devuelve el dinero en Mercado Pago (filtro *Por reembolsar*).

Las ventas de mostrador se descuentan a mano (cambia la existencia).

## Datos de la tienda

**`CONFIG`**, al inicio del `<script>` en `index.html`: nombre, WhatsApp (formato `521` + 10 dígitos), dirección, Google Maps, Facebook y horario.

## Configurar Mercado Pago

1. Cuenta de vendedor verificada en Mercado Pago, con CLABE para retirar.
2. [mercadopago.com.mx/developers](https://www.mercadopago.com.mx/developers) → **Tus integraciones → Crear aplicación** (Checkout Pro). Copia el **Access Token** (primero el de prueba).
3. En la aplicación, **Webhooks**: URL `https://TU-PROYECTO.supabase.co/functions/v1/mp-webhook` (modo prueba y productivo), evento **Pagos**. Copia la **clave secreta**.
4. Supabase → **Edge Functions → Secrets**: `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SITE_URL` (dirección pública de la tienda).
5. Supabase → **Edge Functions → Deploy a new function**: crea `mp-checkout` y `mp-webhook` pegando `supabase/functions/<nombre>/index.ts`. En las dos apaga **Verify JWT**.
6. **SQL Editor**: vuelve a correr `supabase/schema.sql`. Hazlo al mismo tiempo que publicas la tienda nueva.
7. Prueba con las cuentas y tarjetas de prueba de Mercado Pago. Después cambia `MP_ACCESS_TOKEN` (y la clave secreta) por los productivos y haz una compra real chica.

Nunca pongas el Access Token en `config.js` ni en el repositorio.

## Cuentas de comprador (opcional, gratis)

El cliente puede pedir sin cuenta. Con cuenta ve *Mis pedidos* y sus tickets. El botón *Entrar* aparece solo cuando hay un proveedor activado.

1. Vuelve a correr `supabase/schema.sql`.
2. Supabase → **Authentication → Sign In / Providers**: activa *Allow new users to sign up* y deja *Confirm email* encendido.
3. Supabase → **Authentication → URL Configuration**: *Site URL* = dirección pública de la tienda; en *Redirect URLs* agrega esa misma dirección.
4. **Google**: en [console.cloud.google.com](https://console.cloud.google.com) crea un proyecto → **Google Auth Platform** (pantalla de consentimiento: *External*, publícala) → **Clients → Create client → Web application**. En *Authorized redirect URIs* pega la *Callback URL* que muestra Supabase en el proveedor Google (`https://TU-PROYECTO.supabase.co/auth/v1/callback`). Copia *Client ID* y *Client Secret* en Supabase y activa el proveedor.
5. **Facebook** (si lo quieres): en [developers.facebook.com](https://developers.facebook.com) crea una app con *Facebook Login*, pide el permiso `email`, pon la misma *Callback URL*, la dirección de `privacidad.html` como política de privacidad y publica la app. Copia *App ID* y *App Secret* en Supabase.

### Registro con correo y contraseña

Supabase solo envía correos a clientes con un servidor propio. Con un Gmail del expendio es gratis (unos 500 al día):

1. En la cuenta de Google del expendio activa la **verificación en 2 pasos** y crea una **contraseña de aplicación** en [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
2. Supabase → **Authentication → Emails → SMTP Settings** → *Enable custom SMTP*: host `smtp.gmail.com`, puerto `465`, usuario y *sender email* = el Gmail, contraseña = la de aplicación, nombre `Expendio Bimbo`.
3. **Authentication → Emails → Templates**:
   - *Confirm signup*, asunto `Confirma tu cuenta`, cuerpo:
     ```html
     <p>Hola, confirma tu cuenta de Expendio Bimbo:</p>
     <p><a href="{{ .ConfirmationURL }}">Confirmar mi cuenta</a></p>
     <p>Si no fuiste tú, ignora este correo.</p>
     ```
   - *Reset password*, asunto `Cambia tu contraseña`, cuerpo:
     ```html
     <p>Para elegir una contraseña nueva en Expendio Bimbo:</p>
     <p><a href="{{ .ConfirmationURL }}">Cambiar mi contraseña</a></p>
     <p>Si no fuiste tú, ignora este correo.</p>
     ```

4. En `index.html`, dentro de `CONFIG`, cambia `registroCorreo:false` a `true` y publica. Mientras esté en `false` no aparece el formulario de correo.

La contraseña de aplicación va solo en Supabase, nunca en el repositorio. Deja *Confirm email* encendido.

Revisa el texto de `privacidad.html` antes de publicarlo. Si un cliente pide borrar su cuenta: Supabase → **Authentication → Users** → eliminar (sus pedidos quedan sin cuenta; para borrar también su nombre y teléfono, edita la tabla `orders`).

## Logo

Sube el archivo oficial del logo que te proporcionó Bimbo como `assets/logo.png` (fondo transparente, unos 200 px de alto). Si el archivo no existe, la página solo muestra el nombre.

## Publicar con GitHub Pages

1. **Settings → Pages**.
2. En *Source* elige **Deploy from a branch**, rama **main**, carpeta **/ (root)** → **Save**.
3. En 1–2 minutos queda en `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

### Dominio propio (opcional)

Compra un dominio (por ejemplo `expendiobimbo-tucolonia.mx`) en Namecheap, GoDaddy, Cloudflare o Neubox. Luego, en **Settings → Pages → Custom domain**, escríbelo y sigue las instrucciones de DNS que muestra GitHub. Activa **Enforce HTTPS**.
