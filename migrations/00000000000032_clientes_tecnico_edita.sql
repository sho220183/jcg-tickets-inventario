-- =========================================
-- Migración 032: Los técnicos pueden crear y editar clientes (no eliminar)
--
-- Antes: INSERT y UPDATE sobre "clientes" eran solo para admin (013), pero la
-- pantalla Clientes mostraba "Nuevo" y "Editar" a todo el staff, así que un
-- técnico veía los botones y la base le rechazaba la operación.
--
-- Ahora: admin y técnico crean/editan. DELETE sigue siendo solo admin
-- (policy "admin_elimina_clientes", migración 025, no se toca).
--
-- Extra de seguridad: vincular un cliente con un usuario del portal
-- (portal_user_id) da acceso de lectura a sus tickets. Como ahora el técnico
-- puede hacer UPDATE, ese campo queda protegido por trigger: solo un admin
-- (o el SQL Editor / service_role, donde auth.uid() es nulo) puede cambiarlo.
-- =========================================

drop policy if exists "admin_gestiona_clientes" on clientes;
drop policy if exists "admin_edita_clientes" on clientes;

create policy "staff_crea_clientes" on clientes
  for insert with check (auth_rol() in ('admin', 'tecnico'));

create policy "staff_edita_clientes" on clientes
  for update
  using (auth_rol() in ('admin', 'tecnico'))
  with check (auth_rol() in ('admin', 'tecnico'));

create or replace function proteger_portal_user_id()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and auth_rol() is distinct from 'admin' then
    if tg_op = 'INSERT' and new.portal_user_id is not null then
      raise exception 'Solo un administrador puede vincular un cliente al portal.';
    elsif tg_op = 'UPDATE' and new.portal_user_id is distinct from old.portal_user_id then
      raise exception 'Solo un administrador puede cambiar el acceso al portal de un cliente.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_portal_user_id on clientes;
create trigger trg_proteger_portal_user_id
  before insert or update on clientes
  for each row execute function proteger_portal_user_id();

revoke execute on function proteger_portal_user_id() from public, anon, authenticated;
