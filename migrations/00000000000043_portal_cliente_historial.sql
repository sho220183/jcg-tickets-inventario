-- =========================================
-- Migración 043: portal del cliente ampliado (Sprint 13, bloque C)
--
-- 1) SEGURIDAD: tecnico_tiene_acceso_ticket() ahora exige que el usuario sea un TÉCNICO
--    ACTIVO (auth_rol() = 'tecnico'). Antes, un técnico desactivado seguía leyendo por API
--    los eventos, fotos y equipos de los tickets que tenía asignados o había creado.
-- 2) Historial visible al cliente: cada nota tiene "visible_cliente" (false por defecto,
--    hay que marcarla a propósito). Los cambios de estado los ve siempre.
-- 3) El cliente puede ver la ficha de SUS equipos (solo lectura).
-- 4) El personal puede marcar/desmarcar una NOTA como visible, sin poder editar su texto.
-- =========================================

create or replace function tecnico_tiene_acceso_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth_rol() = 'tecnico' and (
    exists (select 1 from ticket_tecnicos tt where tt.ticket_id = p_ticket_id and tt.profile_id = auth.uid())
    or exists (select 1 from tickets t where t.id = p_ticket_id and t.created_by = auth.uid())
    or exists (
      select 1 from grupo_miembros gm
      join grupo_clientes gc on gc.grupo_id = gm.grupo_id
      join tickets t on t.cliente_id = gc.cliente_id
      where gm.profile_id = auth.uid() and t.id = p_ticket_id
    )
  );
$$;

alter table ticket_eventos add column visible_cliente boolean not null default false;

create policy "cliente_ve_eventos_visibles" on ticket_eventos
  for select using (
    (visible_cliente or tipo = 'cambio_estado')
    and ticket_id in (
      select t.id from tickets t
      where t.cliente_id in (select c.id from clientes c where c.portal_user_id = (select auth.uid()))
    )
  );

create policy "cliente_ve_equipos_propios" on equipos_reparacion
  for select using (
    ticket_id in (
      select t.id from tickets t
      where t.cliente_id in (select c.id from clientes c where c.portal_user_id = (select auth.uid()))
    )
  );

-- Del historial solo se puede cambiar la visibilidad (nunca el texto), y solo de notas.
revoke update on ticket_eventos from anon, authenticated;
grant update (visible_cliente) on ticket_eventos to authenticated;

create policy "staff_marca_nota_visible" on ticket_eventos
  for update
  using (tipo = 'nota' and (auth_rol() = 'admin' or tecnico_tiene_acceso_ticket(ticket_id)))
  with check (tipo = 'nota' and (auth_rol() = 'admin' or tecnico_tiene_acceso_ticket(ticket_id)));
