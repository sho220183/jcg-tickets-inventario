-- =========================================
-- Migración 041: alertas automáticas (Sprint 13, bloque A)
--
-- Tres casos que "requieren atención":
--   * reparacion_atrasada : la fecha estimada de entrega ya pasó y el equipo no está listo/entregado.
--   * ticket_estancado    : sin movimiento hace 7 días (tickets) o 3 días (reparaciones).
--   * garantia_por_vencer : la garantía de un equipo entregado vence en los próximos 7 días.
--
-- Cómo se usan:
--   1) La vista v_alertas_actuales es lo que muestra el Dashboard (cada usuario ve solo lo
--      que su rol/RLS le permite).
--   2) generar_alertas() corre todos los días (pg_cron) y manda UN email por caso a los
--      técnicos asignados (o a los admins si no hay ninguno). La garantía también avisa al cliente.
--   3) enviar_resumen_semanal() corre los lunes y manda un resumen a cada admin.
--
-- Para no repetir avisos, cada caso se registra en alertas_enviadas. Un caso vuelve a avisar
-- solo si cambia su "referencia" (nueva fecha de entrega, o hubo movimiento y se volvió a estancar).
-- Horario: 11:00 UTC = 08:00 en Asunción.
-- =========================================

-- El resumen semanal no pertenece a un ticket concreto.
alter table notificaciones alter column ticket_id drop not null;

create table alertas_enviadas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  ticket_id uuid not null references tickets(id) on delete cascade,
  referencia text not null,
  enviada_at timestamptz not null default now(),
  unique (tipo, ticket_id, referencia)
);
create index idx_alertas_enviadas_ticket on alertas_enviadas (ticket_id);
alter table alertas_enviadas enable row level security;  -- sin policies: solo las funciones escriben
revoke all on alertas_enviadas from anon, authenticated;

-- ---------- Vista: casos actuales ----------
create view v_alertas_actuales with (security_invoker = true) as
select 'reparacion_atrasada'::text as tipo,
       t.id as ticket_id, t.codigo, t.titulo, c.nombre as cliente,
       ((now() at time zone 'America/Asuncion')::date - q.fecha_estimada_entrega)::int as dias,
       q.fecha_estimada_entrega::text as referencia,
       'Entrega estimada para el ' || to_char(q.fecha_estimada_entrega, 'DD/MM/YYYY') as detalle
from tickets t
join equipos_reparacion q on q.ticket_id = t.id
join clientes c on c.id = t.cliente_id
where t.tipo = 'reparacion'
  and t.estado not in ('resuelto', 'cerrado')
  and q.fecha_estimada_entrega < (now() at time zone 'America/Asuncion')::date

union all

select 'ticket_estancado',
       t.id, t.codigo, t.titulo, c.nombre,
       floor(extract(epoch from (now() - m.ultimo)) / 86400)::int,
       (m.ultimo at time zone 'America/Asuncion')::date::text,
       'Sin movimiento desde el ' || to_char(m.ultimo at time zone 'America/Asuncion', 'DD/MM/YYYY')
from tickets t
join clientes c on c.id = t.cliente_id
cross join lateral (
  select greatest(t.updated_at, coalesce(max(e.created_at), t.updated_at)) as ultimo
  from ticket_eventos e where e.ticket_id = t.id
) m
where t.tipo in ('soporte', 'reparacion')
  and t.estado not in ('resuelto', 'cerrado')
  and now() - m.ultimo >= case when t.tipo = 'reparacion' then interval '3 days' else interval '7 days' end

union all

select 'garantia_por_vencer',
       t.id, t.codigo, t.titulo, c.nombre,
       (g.fin - (now() at time zone 'America/Asuncion')::date)::int,
       g.fin::text,
       'La garantía vence el ' || to_char(g.fin, 'DD/MM/YYYY')
from tickets t
join equipos_reparacion q on q.ticket_id = t.id
join clientes c on c.id = t.cliente_id
cross join lateral (
  select ((q.fecha_entrega_real at time zone 'America/Asuncion')::date + q.garantia_dias) as fin
) g
where q.fecha_entrega_real is not null
  and q.garantia_dias > 0
  and g.fin between (now() at time zone 'America/Asuncion')::date
                and (now() at time zone 'America/Asuncion')::date + 7;

revoke all on v_alertas_actuales from anon;
grant select on v_alertas_actuales to authenticated, service_role;

-- ---------- Envío diario ----------
create or replace function generar_alertas()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_nuevas int := 0;
  v_asunto text;
  v_cuerpo text;
begin
  for r in
    select a.* from v_alertas_actuales a
    where not exists (
      select 1 from alertas_enviadas x
      where x.tipo = a.tipo and x.ticket_id = a.ticket_id and x.referencia = a.referencia
    )
  loop
    insert into alertas_enviadas (tipo, ticket_id, referencia)
    values (r.tipo, r.ticket_id, r.referencia)
    on conflict do nothing;
    v_nuevas := v_nuevas + 1;

    v_asunto := case r.tipo
      when 'reparacion_atrasada' then 'Reparación atrasada — ' || r.codigo
      when 'ticket_estancado'    then 'Ticket sin movimiento — ' || r.codigo
      else 'Garantía por vencer — ' || r.codigo
    end;
    v_cuerpo := case r.tipo
      when 'reparacion_atrasada' then 'La reparación ' || r.codigo || ' (' || r.cliente || ') está atrasada ' || r.dias || ' día(s). ' || r.detalle || '.'
      when 'ticket_estancado'    then 'El ticket ' || r.codigo || ' (' || r.cliente || ') lleva ' || r.dias || ' día(s) sin movimiento. ' || r.detalle || '.'
      else 'La garantía de la reparación ' || r.codigo || ' (' || r.cliente || ') vence en ' || r.dias || ' día(s). ' || r.detalle || '.'
    end || E'\n\n' || r.titulo || E'\n\nAbrilo en el panel: https://jcg-tickets-inventario.netlify.app/tickets/' || r.ticket_id;

    -- Técnicos asignados; si no hay ninguno, los administradores.
    insert into notificaciones (ticket_id, canal, destinatario_tipo, destinatario_id, destinatario_contacto, asunto, mensaje)
    select r.ticket_id, 'email', 'tecnico', p.id, p.email, v_asunto,
           'Hola ' || p.nombre_completo || E',\n\n' || v_cuerpo
    from profiles p
    where p.activo and p.notificar_email and p.email is not null
      and (
        p.id in (select profile_id from ticket_tecnicos where ticket_id = r.ticket_id)
        or (p.rol = 'admin' and not exists (select 1 from ticket_tecnicos where ticket_id = r.ticket_id))
      );

    -- La garantía por vencer también se le avisa al cliente.
    if r.tipo = 'garantia_por_vencer' then
      insert into notificaciones (ticket_id, canal, destinatario_tipo, destinatario_id, destinatario_contacto, asunto, mensaje)
      select r.ticket_id, 'email', 'cliente', c.id, c.email,
             'Tu garantía vence pronto — ' || r.codigo,
             'Hola ' || coalesce(nullif(c.contacto_nombre, ''), c.nombre) || E',\n\n' ||
             'Te avisamos que la garantía de la reparación de tu equipo (ticket ' || r.codigo || ') vence en ' || r.dias ||
             ' día(s). ' || r.detalle || E'.\nSi notás algún problema relacionado con el trabajo realizado, comunicate con nosotros antes de esa fecha.\n\nJCG InfraTech'
      from tickets t join clientes c on c.id = t.cliente_id
      where t.id = r.ticket_id and c.notificar_email and c.email is not null;
    end if;
  end loop;

  return v_nuevas;
end;
$$;

-- ---------- Resumen semanal a los administradores ----------
create or replace function enviar_resumen_semanal()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total int;
  v_lineas text;
  v_enviados int;
begin
  select count(*) into v_total from v_alertas_actuales;
  if v_total = 0 then return 0; end if;

  select string_agg(
           '• ' || case tipo when 'reparacion_atrasada' then 'Atrasada' when 'ticket_estancado' then 'Sin movimiento' else 'Garantía' end ||
           ' — ' || codigo || ' (' || cliente || '): ' || detalle,
           E'\n' order by tipo, dias desc)
  into v_lineas
  from (select * from v_alertas_actuales order by tipo, dias desc limit 40) x;

  insert into notificaciones (ticket_id, canal, destinatario_tipo, destinatario_id, destinatario_contacto, asunto, mensaje)
  select null, 'email', 'tecnico', p.id, p.email,
         'Resumen semanal — ' || v_total || ' caso(s) requieren atención',
         'Hola ' || p.nombre_completo || E',\n\nEstos son los casos que requieren atención esta semana:\n\n' || v_lineas ||
         E'\n\nVer el detalle en el Dashboard: https://jcg-tickets-inventario.netlify.app/\n\nJCG InfraTech'
  from profiles p
  where p.activo and p.rol = 'admin' and p.notificar_email and p.email is not null;

  get diagnostics v_enviados = row_count;
  return v_enviados;
end;
$$;

revoke execute on function generar_alertas() from public, anon, authenticated;
grant  execute on function generar_alertas() to service_role;
revoke execute on function enviar_resumen_semanal() from public, anon, authenticated;
grant  execute on function enviar_resumen_semanal() to service_role;

-- ---------- Programación (pg_cron) ----------
-- (el seguimiento de PRO-TI-001 ya corre a las 11:00 UTC; estos van unos minutos después)
select cron.schedule('jcg-alertas-diarias', '10 11 * * *', $$ select public.generar_alertas(); $$);
select cron.schedule('jcg-resumen-semanal', '20 11 * * 1', $$ select public.enviar_resumen_semanal(); $$);
