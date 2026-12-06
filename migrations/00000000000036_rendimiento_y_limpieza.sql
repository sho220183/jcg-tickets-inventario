-- =========================================
-- Migración 036: Rendimiento menor y limpieza
--
-- 1) (select auth.uid()) en 3 policies: así Postgres evalúa auth.uid() una
--    sola vez por consulta y no por cada fila (aviso auth_rls_initplan).
-- 2) Índices en claves foráneas sin índice (aviso unindexed_foreign_keys).
--    Sin ellos, borrar/actualizar la fila "padre" obliga a escanear la tabla
--    hija completa. Hoy el volumen es chico; esto evita que duela después.
-- 3) Elimina la tabla vieja "notificaciones_email" (reemplazada por
--    "notificaciones" en la 016) SOLO si está vacía.
-- =========================================

-- 1) policies
drop policy if exists "ver_propio_perfil" on profiles;
create policy "ver_propio_perfil" on profiles
  for select using (id = (select auth.uid()) or auth_rol() = 'admin');

drop policy if exists "cliente_ve_su_propio_registro" on clientes;
create policy "cliente_ve_su_propio_registro" on clientes
  for select using (portal_user_id = (select auth.uid()));

drop policy if exists "cliente_ve_sus_tickets" on tickets;
create policy "cliente_ve_sus_tickets" on tickets
  for select using (
    cliente_id in (select id from clientes where portal_user_id = (select auth.uid()))
  );

-- 2) índices de claves foráneas
create index if not exists idx_clientes_portal_user          on clientes (portal_user_id);
create index if not exists idx_grupo_clientes_cliente        on grupo_clientes (cliente_id);
create index if not exists idx_grupo_miembros_profile        on grupo_miembros (profile_id);
create index if not exists idx_inv_movimientos_usuario       on inventario_movimientos (usuario_id);
create index if not exists idx_seguimientos_cliente          on seguimientos_programados (cliente_id);
create index if not exists idx_seguimientos_ticket_generado  on seguimientos_programados (ticket_generado_id);
create index if not exists idx_checklist_items_completado_por on ticket_checklist_items (completado_por);
create index if not exists idx_checklist_items_plantilla_item on ticket_checklist_items (plantilla_item_id);
create index if not exists idx_ticket_eventos_autor          on ticket_eventos (autor_id);
create index if not exists idx_ticket_fotos_subido_por       on ticket_fotos (subido_por);
create index if not exists idx_ticket_inventario_item        on ticket_inventario (item_id);
create index if not exists idx_ticket_proc_inventario_item   on ticket_procedimientos (inventario_item_id);
create index if not exists idx_ticket_proc_plantilla         on ticket_procedimientos (plantilla_id);
create index if not exists idx_tickets_created_by            on tickets (created_by);

-- 3) tabla vieja, solo si está vacía
do $$
begin
  if to_regclass('public.notificaciones_email') is not null then
    if (select count(*) from public.notificaciones_email) = 0 then
      drop table public.notificaciones_email;
    else
      raise notice 'notificaciones_email tiene filas: no se elimina.';
    end if;
  end if;
end $$;
