-- =========================================
-- Migración 035: Funciones — search_path fijo y permisos de ejecución
--
-- (a) search_path = public en todas las funciones que no lo tenían. Evita que
--     un objeto homónimo en otro esquema "secuestre" una función SECURITY
--     DEFINER (aviso function_search_path_mutable del Security Advisor).
--
-- (b) EXECUTE: Supabase expone como API (/rest/v1/rpc/...) toda función de
--     "public" ejecutable por anon/authenticated. Se cierra lo que no debe
--     llamarse desde afuera:
--       - funciones de trigger: nadie las llama a mano; el trigger corre igual
--         (el permiso EXECUTE se chequea al CREAR el trigger, no al dispararlo).
--       - auth_rol() y tecnico_tiene_acceso_ticket(): las evalúan las policies
--         con el rol de quien consulta, por eso "authenticated" CONSERVA el
--         permiso; solo se le quita a anon/public.
--       - crear_ticket_procedimiento() y generar_seguimientos_vencidos(): las
--         llama el frontend (authenticated); se asegura que anon no pueda.
-- =========================================

-- (a) search_path
alter function public.set_updated_at()                              set search_path = public;
alter function public.registrar_evento_cambio_estado()              set search_path = public;
alter function public.tecnico_tiene_acceso_ticket(uuid)             set search_path = public;
alter function public.aplicar_movimiento_inventario()               set search_path = public;
alter function public.proteger_ticket_procedimiento()               set search_path = public;
alter function public.bloquear_si_ticket_cerrado()                  set search_path = public;
alter function public.estado_legible(ticket_estado)                 set search_path = public;
alter function public.encolar_notificacion_asignacion()             set search_path = public;
alter function public.completar_fecha_entrega_reparacion()          set search_path = public;
alter function public.estado_legible_ticket(ticket_tipo, ticket_estado) set search_path = public;
alter function public.encolar_notificaciones_estado()               set search_path = public;
alter function public.procedimiento_legible(procedimiento_tipo)    set search_path = public;

-- (b1) funciones de trigger: nadie las invoca por la API
revoke execute on function public.set_updated_at()                     from public, anon, authenticated;
revoke execute on function public.registrar_evento_cambio_estado()     from public, anon, authenticated;
revoke execute on function public.aplicar_movimiento_inventario()      from public, anon, authenticated;
revoke execute on function public.proteger_ticket_procedimiento()      from public, anon, authenticated;
revoke execute on function public.proteger_item_checklist()            from public, anon, authenticated;
revoke execute on function public.validar_y_aplicar_cierre_procedimiento() from public, anon, authenticated;
revoke execute on function public.bloquear_si_ticket_cerrado()         from public, anon, authenticated;
revoke execute on function public.completar_fecha_entrega_reparacion() from public, anon, authenticated;
revoke execute on function public.encolar_notificacion_asignacion()    from public, anon, authenticated;
revoke execute on function public.encolar_notificaciones_estado()      from public, anon, authenticated;
revoke execute on function public.handle_new_user()                    from public, anon, authenticated;

-- (b2) helpers de RLS: solo usuarios con sesión
revoke execute on function public.auth_rol()                           from public, anon;
revoke execute on function public.tecnico_tiene_acceso_ticket(uuid)    from public, anon;
grant  execute on function public.auth_rol()                           to authenticated, service_role;
grant  execute on function public.tecnico_tiene_acceso_ticket(uuid)    to authenticated, service_role;

-- (b3) RPC que usa el frontend: solo usuarios con sesión
revoke execute on function public.generar_seguimientos_vencidos() from public, anon;
grant  execute on function public.generar_seguimientos_vencidos() to authenticated, service_role;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname = 'crear_ticket_procedimiento'
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
