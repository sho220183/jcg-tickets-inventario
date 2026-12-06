# Sprint 12 — "Taller completo"

## Qué trae
- **A. Comprobantes PDF (A4)** de ingreso y de entrega, desde la ficha del equipo.
- **B. Etiqueta QR (70x40 mm)**: el QR abre el ticket en el panel (requiere login).
- **C. Aprobación de presupuesto por enlace**: el cliente recibe un email, abre
  `/aprobar/<token>` sin crear cuenta y aprueba o rechaza (comentario opcional).

## Orden de despliegue (importa)
1. **Desplegar la Edge Function pública** (desde la carpeta del repo):
   `npx supabase functions deploy aprobar-presupuesto --no-verify-jwt`
   (`--no-verify-jwt` es necesario: el cliente no tiene sesión.)
2. **Ejecutar la migración** `00000000000038_presupuesto_enlaces.sql` en el SQL Editor.
3. **Mergear el PR** (Netlify publica el front con la ruta `/aprobar/:token`).

## Cómo funciona la seguridad (píldora)
- El enlace lleva un **token aleatorio de 256 bits en hex** (64 caracteres). En la base
  solo se guarda su **hash SHA-256**: aunque alguien lea la tabla, no puede reconstruir
  ningún enlace (igual que con las contraseñas).
- **Vence a los 7 días**, **se usa una sola vez** y deja de valer si el ticket se cierra
  o si el monto del presupuesto cambia después de enviarlo.
- Las funciones que leen/registran la decisión solo las ejecuta `service_role`
  (la Edge Function). `anon` y `authenticated` no pueden llamarlas.
- Reenviar el presupuesto anula el enlace anterior sin usar.
- La URL base del email está fija en la función SQL `generar_enlace_presupuesto`
  (`https://jcg-tickets-inventario.netlify.app`). Si cambia el dominio, se edita ahí
  y en `ORIGENES_PERMITIDOS` de la Edge Function.

## REVISAR antes de usar con clientes
- `src/lib/empresa.js`: las **condiciones del ingreso/entrega** y `DIAS_RETIRO = 30`
  son un texto provisorio redactado a partir de la plantilla de presupuestos. Ajustalos.
- El comprobante de entrega muestra como "Importe del trabajo" el presupuesto estimado.
- Marca: la plantilla y el logo dicen "JCG InfraTech"; el panel dice "JCG Infotech".

## Hallazgo (previo a este sprint, no corregido acá)
Reabrir un ticket **cerrado** cambiando su estado falla: el trigger que registra el
cambio de estado inserta el evento mientras el ticket aún figura como cerrado y
`bloquear_si_ticket_cerrado` lo rechaza. Conviene resolverlo en el próximo sprint.
