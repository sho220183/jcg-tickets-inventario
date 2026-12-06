# Sprint 11 — Blindaje (migraciones 032 a 036)

## Qué cambia
| Migración | Cambio |
|---|---|
| 032 | **Técnicos crean y editan clientes; solo admin elimina.** Además, solo un admin puede vincular un cliente al portal (`portal_user_id`). |
| 033 | Inventario: el técnico ve, crea y edita ítems; **solo admin elimina**. |
| 034 | `auth_rol()` respeta `profiles.activo`: un usuario dado de baja pierde todos sus permisos al instante. `handle_new_user` crea perfil de staff **solo** si el alta trae `app_metadata.tipo_usuario = 'staff'` (antes, cualquier alta —incluido un usuario del portal— quedaba como técnico). |
| 035 | `search_path` fijo en 12 funciones y cierre de `EXECUTE` a `anon` (y a `authenticated` en funciones de trigger). |
| 036 | `(select auth.uid())` en 3 policies, 14 índices en claves foráneas y baja de la tabla vacía `notificaciones_email`. |

Frontend: `ProtectedRoute` muestra "Tu cuenta está desactivada" a un staff con `activo = false`. La Edge Function `create-user` envía la marca `tipo_usuario: 'staff'`.

## Orden de despliegue (importa)
1. **Edge Function primero:** `npx supabase functions deploy create-user`
   (inofensivo con el trigger viejo; con el nuevo es obligatorio).
2. **SQL Editor, en orden:** 032, 033, 034, 035, 036.
3. Deploy del frontend (merge del PR en main → Netlify).

Si corrés la 034 antes de desplegar la función, el alta de usuarios desde la app crea el usuario en Auth pero **sin perfil**.

## Verificado antes de entregar
Las 5 migraciones se probaron contra la base real dentro de una transacción revertida (no quedó nada aplicado):
técnico inserta y edita clientes; técnico NO elimina clientes ni inventario; técnico NO cambia `portal_user_id`; técnico desactivado ve 0 clientes pero lee su perfil; `anon` no ejecuta `auth_rol()`; `authenticated` no ejecuta funciones de trigger; 0 funciones sin `search_path`. `npm run build` y `npm run lint` sin errores.

## Cosas a tener en cuenta
- **Altas de staff solo desde la app** (Técnicos → nuevo usuario). Un usuario creado a mano en Authentication → Users ya no recibe perfil automático.
- Los usuarios del portal ya no reciben perfil de técnico por accidente (hoy hay 0 usuarios de portal, así que no hay nada que reparar).
- Las 4 notificaciones pendientes viejas **no se tocaron**: revisalas en la pantalla Notificaciones y reintentá o descartá.
- Fuera de alcance (a propósito): protección contra contraseñas filtradas (solo plan Pro) y los 85 avisos "multiple permissive policies" (son por diseño admin + staff).

## Pendiente tuyo
Confirmar en Supabase → Authentication → Sign In / Providers que **"Allow new users to sign up"** esté desactivado.
