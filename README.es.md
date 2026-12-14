# leave-a-mark

[![npm](https://img.shields.io/npm/v/leave-a-mark)](https://www.npmjs.com/package/leave-a-mark) [![tests](https://github.com/KanuSaru/leave-a-mark/actions/workflows/tests.yml/badge.svg)](https://github.com/KanuSaru/leave-a-mark/actions/workflows/tests.yml)

[English](README.md) · Español

Pruébalo (la demo solo finge enviar): **[guestbook.erickdonado.com](https://guestbook.erickdonado.com/es/)**

Un libro de visitas para sitios personales. Los visitantes dejan su nombre, un enlace y un
mensaje; tú lees cada uno antes de que aparezca; y te llega un **mensaje de Discord o un
correo** en cuanto alguien firma. El mismo worker puede guardar también **comentarios** bajo
cada una de tus páginas: sin cuentas, solo un nombre, y esperan tu aprobación como el resto.

Tiene dos mitades:

- **El widget**: un formulario pequeño y la lista de mensajes, para cualquier página. Un
  elemento personalizado (`<leave-a-mark>`) y un componente de React, en inglés y español,
  sin dependencias.
- **El worker**: un pequeño servidor propio en el plan gratuito de Cloudflare que guarda los
  mensajes en una base de datos, deja fuera a los bots con Turnstile y te envía los avisos.

Tu sitio puede seguir siendo completamente estático (GitHub Pages, Neocities, Nekoweb, lo que sea).

```html
<leave-a-mark api="https://guestbook.tu.workers.dev" site-key="0x4AAA…" lang="es"></leave-a-mark>
<script src="https://cdn.jsdelivr.net/npm/leave-a-mark@1/dist/leave-a-mark.js"></script>
```

Para verlo sin configurar nada, prueba la demo en [guestbook.erickdonado.com](https://guestbook.erickdonado.com/es/) o abre `demo/index.html`.

## Configura el worker (una vez, unos 15 minutos)

Necesitas Node 18 o más reciente y una cuenta gratuita de Cloudflare (sin tarjeta de crédito).

1. **Descarga este repo e inicia sesión en Cloudflare:**
   ```bash
   git clone https://github.com/KanuSaru/leave-a-mark.git
   cd leave-a-mark/worker
   cp wrangler.example.toml wrangler.toml
   npx wrangler login
   ```
   `wrangler.toml` guarda tu propia configuración. Git lo ignora, así que se queda en tu computador.

2. **Crea la base de datos.** El primer comando imprime un `database_id`: pégalo en `wrangler.toml`.
   ```bash
   npx wrangler d1 create guestbook
   npx wrangler d1 execute guestbook --remote --file=schema.sql
   ```

3. **Di qué sitios pueden usarlo.** En `wrangler.toml`, pon en `ALLOWED_ORIGINS` la dirección
   de tu sitio (para `https://tu.github.io/home/` es `https://tu.github.io`), y en
   `SITE_NAME` el nombre que quieras para los avisos.

4. **Crea la verificación anti-bots.** En el panel de Cloudflare: Turnstile → Add widget. Agrega
   el nombre de host de tu sitio, modo **Managed**. Obtienes una **site key** (pública, va en
   tu página) y una **secret key** (privada, siguiente paso). Para probarlo antes en tu
   computadora, usa las claves de prueba de Turnstile (ver Bueno saber) en vez de agregar
   `localhost` aquí.

5. **Guarda los dos secretos.** Cada comando te pide pegar el valor:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET   # la secret key de Turnstile
   npx wrangler secret put ADMIN_KEY          # una contraseña larga y aleatoria: openssl rand -hex 24
   ```
   Guarda la ADMIN_KEY en un gestor de contraseñas. Es la que abre tu página de administración.

6. **Publícalo:**
   ```bash
   npx wrangler deploy
   ```
   Imprime la dirección del worker, algo como `https://guestbook.TUNOMBRE.workers.dev`.

> Los secretos nunca van en `wrangler.toml`, en el código de tu sitio ni en un repo público.
> En tu página solo van la dirección del worker y la **site** key de Turnstile.

## Recibe avisos

Los dos son opcionales; configura uno o ambos. Después de agregar uno no hay nada más que
hacer: los secretos aplican de inmediato.

### Un mensaje de Discord

1. En un servidor de Discord tuyo (uno privado, solo contigo, funciona bien): Ajustes del
   servidor → Integraciones → Webhooks → Nuevo webhook. Elige el canal y copia la URL del webhook.
2. ```bash
   npx wrangler secret put DISCORD_WEBHOOK
   ```

El mensaje muestra quién firmó, su enlace y lo que escribió, con un enlace a tu página de
administración. Las menciones están desactivadas, así que un desconocido no puede hacer
ping a `@everyone`.

Trata la URL del webhook como una contraseña: cualquiera que la tenga puede publicar en ese canal.

### Un correo

Los correos pasan por [Resend](https://resend.com), que tiene un plan gratuito.

1. Crea una cuenta de Resend con el correo donde quieres recibir los avisos, y crea una API key.
2. ```bash
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put ALERT_EMAIL      # el mismo correo de tu cuenta de Resend
   ```

Sin un dominio propio, Resend solo entrega al correo de tu propia cuenta, que es justo este
caso. Cuando tengas un dominio verificado allí, puedes configurar `ALERT_FROM` (por ejemplo
`Guestbook <guestbook@tu-dominio>`) y enviar a cualquier dirección.

Si un aviso falla (un webhook borrado, por ejemplo), el mensaje igual se guarda; el error
aparece en `npx wrangler tail`.

## Aprobar mensajes

Abre `https://guestbook.TUNOMBRE.workers.dev/admin` y escribe tu ADMIN_KEY. El navegador te
recuerda por 30 días. Los mensajes nuevos esperan arriba: **Approve** los pone en tu sitio,
**Delete** los elimina. Los aprobados también se pueden eliminar después. Esta página está
en inglés.

**Reply** debajo de cualquier mensaje escribe una respuesta que aparece bajo él en tu sitio,
marcada "Respuesta" (cambia la palabra con `label-reply`, por ejemplo `label-reply="Kanu dice"`).
Hay una respuesta por mensaje: responder otra vez la reemplaza, y **Remove reply** la quita.
Una respuesta a un mensaje en espera aparece cuando lo apruebas.

La clave nunca forma parte de una dirección, así que no se puede filtrar por tu historial,
una captura de pantalla o un aviso. Tras 5 claves equivocadas, el inicio de sesión espera
15 minutos para quien las escribió.

## Ponlo en tu sitio

### Cualquier página

```html
<leave-a-mark api="https://guestbook.tu.workers.dev" site-key="0x4AAA…"></leave-a-mark>
<script src="https://cdn.jsdelivr.net/npm/leave-a-mark@1/dist/leave-a-mark.js"></script>
```

| Atributo | Qué hace |
| --- | --- |
| `api` | La dirección de tu worker. |
| `site-key` | La site key de Turnstile. |
| `lang` | `en` o `es`. Sin él, sigue el `<html lang>` de la página, también cuando cambia. |
| `thread` | Lo convierte en los comentarios de una página en vez del libro de visitas (ver abajo). |
| `parts` | `both` (por defecto), `form` o `entries`, para poner el formulario y los mensajes en lugares distintos. |
| `theme` | Colores de la verificación anti-bots: `auto` (por defecto), `dark` o `light`. |
| `no-title` | Oculta el título "Mensajes". |
| `demo` | Mensajes de ejemplo, y el formulario solo finge enviar. |
| `label-…` | Cambia cualquiera de las palabras: `label-send="Deja tu marca"`. Los nombres están en `src/labels.js`. |

Dispara un evento `signed` cuando el mensaje de un visitante se envió.

### Comentarios en tus páginas

Dale a cada página un hilo, un nombre que tú eliges con letras, números y `. _ ~ : / -`
(hasta 100), y esa página tiene sus propios comentarios:

```html
<leave-a-mark api="…" site-key="…" thread="notas/mi-primera-nota"></leave-a-mark>
```

Las palabras cambian para hablar de comentarios ("Comentario", "Comentar", "Aún no hay
comentarios"), cada página muestra solo los suyos, y esperan tu aprobación junto a los
mensajes del libro de visitas. La página de administración y los avisos dicen en qué página
está cada comentario. Sin `thread` es el libro de visitas, como antes. El límite de 3 mensajes
por hora por persona cuenta el libro de visitas y todas las páginas juntos.

Los hilos necesitan el worker de la versión 1.3 o posterior: un libro de visitas configurado
antes se actualiza con `git pull` y `npx wrangler deploy` en `worker/`, y su base de datos los
recibe sola. Con un worker anterior, una página con hilo dice que sus comentarios no se pueden
cargar, en vez de mostrar los mensajes del libro de visitas.

### React y Next.js

```bash
npm install leave-a-mark
```

```jsx
import { LeaveAMark } from "leave-a-mark/react";

<LeaveAMark api="https://guestbook.tu.workers.dev" siteKey="0x4AAA…" lang="es" />
```

Los props son las mismas opciones en camelCase (`siteKey`, `thread`, `parts`, `theme`, `lang`, `demo`,
`title`, `labels`, `onSigned`). Es un componente de cliente.

### JavaScript sin framework

```js
import { createGuestbook } from "leave-a-mark";

const book = createGuestbook(document.querySelector("#libro"), { api: "…", siteKey: "…" });
book.update({ lang: "es" });
book.reload();
book.destroy();
```

## Hazlo tuyo

Toma la fuente y el color del texto de donde lo pongas. Estas variables CSS cambian lo
demás; ponlas en el libro de visitas o en cualquier contenedor:

```css
leave-a-mark {
  --lm-ink: #e7e2d6;     /* el botón, los nombres */
  --lm-on-ink: #0d0d0c;  /* las palabras sobre el botón */
  --lm-muted: #918c81;   /* fechas, el conteo de caracteres */
  --lm-line: #2b2a26;    /* bordes, las líneas entre mensajes */
  --lm-accent: #7390ff;  /* anillos de foco, la barra junto a los avisos */
  --lm-field: #131312;   /* fondo de los campos de texto */
  --lm-mono: "VT323", monospace; /* fechas y el conteo */
}
```

## Bueno saber

- Los mensajes nuevos nunca son públicos hasta que los apruebas.
- Cada persona puede firmar 3 veces por hora. Su dirección IP nunca se guarda, solo una
  huella de un solo sentido, para ese límite.
- Los nombres tienen hasta 40 caracteres, en una sola línea, y los mensajes hasta 600. Todo
  lo que escriben los visitantes se muestra como texto plano, nunca como HTML.
- El script de la verificación anti-bots viene de Cloudflare y solo carga donde se muestra el formulario.
  Una verificación superada solo cuenta si se superó en uno de tus `ALLOWED_ORIGINS`.
- Para probar en tu computadora, usa juntas las claves de prueba de Turnstile: site key
  `1x00000000000000000000AA` en la página y secreto `1x0000000000000000000000000000000AA` en
  el worker (`.dev.vars` para `wrangler dev`). Siempre pasan, desde cualquier dirección. No
  dejes `localhost` en tus `ALLOWED_ORIGINS` ni en los nombres de host de Turnstile en
  producción: cualquiera puede abrir una página en su propio `localhost`.
- Si tu sitio cambia de dirección más adelante, agrégala a `ALLOWED_ORIGINS` y a los nombres
  de host de Turnstile, y vuelve a correr `npx wrangler deploy`.
- Para actualizar: `git pull`, y luego `npx wrangler deploy` desde `worker/`. Tu
  `wrangler.toml`, tus secretos y tus mensajes quedan como están.

## Trabajar en él

```bash
npm test         # el worker contra una base de datos en memoria, y el widget como etiqueta y en React en una página de prueba (Node 22.5 o más reciente)
npm run build    # vuelve a generar dist/leave-a-mark.js (necesita npm install antes)
```

## Licencia

MIT
