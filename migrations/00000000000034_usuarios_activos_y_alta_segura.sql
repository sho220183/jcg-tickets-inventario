-- =========================================
-- Migración 034: Usuarios dados de baja pierden permisos + alta segura
--
-- 1) auth_rol() ahora devuelve NULL si profiles.activo = false. Todas las
--    policies usan auth_rol(), así que un usuario desactivado queda sin
--    permisos al instante, aunque su sesión siga abierta.
--    (Sigue pudiendo leer su propio perfil: policy "ver_propio_perfil".)
--
-- 2) handle_new_user() crea el perfil de staff SOLO si el usuario se creó
--    con app_metadata.tipo_usuario = 'staff'. Ese campo solo lo puede fijar
--    el servidor (service_role), nunca alguien que se registre por su cuenta.
--    Antes, CUALQUIER alta en Auth (incluido un usuario del portal de
--    clientes) recibía un perfil con rol 'tecnico' y veía todo el panel.
--
-- IMPORTANTE (orden de despliegue): primero desplegar la Edge Function
-- create-user actualizada (envía app_metadata.tipo_usuario), después correr
-- esta migración. Ver LEEME-sprint-11.md.
-- =========================================

create or replace function auth_rol()
returns user_role
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.profiles where id = (select auth.uid()) and activo;
$$;

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'tipo_usuario', '') <> 'staff' then
    return new; -- usuario de portal u otro alta que no es del panel interno
  end if;

  insert into public.profiles (id, nombre_completo, rol, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nombre_completo', new.email),
    'tecnico',
    new.email
  );
  return new;
end;
$$;
