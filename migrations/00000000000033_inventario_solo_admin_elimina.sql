-- =========================================
-- Migración 033: Inventario — solo el admin elimina ítems
--
-- Antes: "staff_gestiona_inventario" (013) era FOR ALL para admin y técnico,
-- o sea que un técnico podía borrar ítems (y con ellos su historial de
-- movimientos). Ahora técnico: ver, crear y editar. Admin: además eliminar.
-- La pantalla Inventario no tiene botón de borrar, así que no cambia la UI.
-- =========================================

drop policy if exists "staff_gestiona_inventario" on inventario_items;

create policy "staff_crea_inventario" on inventario_items
  for insert with check (auth_rol() in ('admin', 'tecnico'));

create policy "staff_edita_inventario" on inventario_items
  for update
  using (auth_rol() in ('admin', 'tecnico'))
  with check (auth_rol() in ('admin', 'tecnico'));

create policy "admin_elimina_inventario" on inventario_items
  for delete using (auth_rol() = 'admin');
