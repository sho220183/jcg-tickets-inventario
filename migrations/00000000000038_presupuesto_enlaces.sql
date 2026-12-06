-- =========================================
-- Migración 038: Aprobación de presupuesto por enlace (Sprint 12, bloque C)
--
-- Flujo: el técnico pulsa "Enviar presupuesto al cliente" en la ficha del
-- equipo -> se genera un enlace con un token aleatorio -> el cliente lo abre
-- SIN iniciar sesión, ve el monto y aprueba o rechaza (con comentario
-- opcional) -> queda registrado en la ficha, en el historial del ticket y se
-- avisa por email a los técnicos asignados.
--
-- Seguridad:
--  * El token tiene ~244 bits de aleatoriedad y NUNCA se guarda: solo su hash
--    SHA-256. Quien lea la tabla no puede reconstruir ningún enlace.
--  * Vence a los 7 días, se usa una sola vez y deja de valer si el ticket se
--    cierra o si cambia el monto del presupuesto después de enviarlo.
--  * La página pública no toca la base: habla con la Edge Function
--    "aprobar-presupuesto", que llama a funciones que SOLO puede ejecutar
--    service_role (anon y authenticated no).
-- =========================================

create table presupuesto_enlaces (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id) on delete cascade,
  token_hash text not null unique,
  monto numeric(12,2) not null,          -- monto "congelado": si cambia, el enlace viejo deja de valer
  expira_at timestamptz not null,
  creado_por uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  usado_at timestamptz,
  decision boolean,                      -- true = aprobó, false = rechazó
  comentario text
);

create index idx_presupuesto_enlaces_ticket on presupuesto_enlaces (ticket_id);
create index idx_presupuesto_enlaces_creado_por on presupuesto_enlaces (creado_por);

alter table presupuesto_enlaces enable row level security;

-- El personal ve el estado de los enlaces de los tickets a los que tiene acceso.
-- No se crean policies de INSERT/UPDATE/DELETE: solo las funciones de abajo escriben.
create policy "staff_ve_enlaces_presupuesto" on presupuesto_enlaces
  for select using (
    auth_rol() = 'admin'
    or (auth_rol() = 'tecnico' and tecnico_tiene_acceso_ticket(ticket_id))
  );

-- Ni siquiera el personal necesita leer el hash del token.
revoke all on presupuesto_enlaces from anon, authenticated;
grant select (id, ticket_id, monto, expira_at, creado_por, created_at, usado_at, decision, comentario)
  on presupuesto_enlaces to authenticated;

-- ---------- 1. Generar el enlace (lo llama el panel, usuario con sesión) ----------
create or replace function generar_enlace_presupuesto(p_ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Dirección pública del panel. Va fija a propósito: así nadie puede hacer que
  -- un email oficial lleve a otro sitio. Si cambia el dominio, se actualiza acá.
  v_base text := 'https://jcg-tickets-inventario.netlify.app';
  v_rol user_role := auth_rol();
  v_t tickets%rowtype;
  v_eq equipos_reparacion%rowtype;
  v_c clientes%rowtype;
  v_token text;
  v_url text;
  v_expira timestamptz := now() + interval '7 days';
  v_email boolean := false;
  v_saludo text;
begin
  if v_rol is null or v_rol not in ('admin', 'tecnico') then
    raise exception 'No tenés permiso para enviar presupuestos.';
  end if;

  select * into v_t from tickets where id = p_ticket_id;
  if not found then raise exception 'El ticket no existe.'; end if;

  if v_rol = 'tecnico' and not tecnico_tiene_acceso_ticket(p_ticket_id) then
    raise exception 'No tenés acceso a este ticket.';
  end if;
  if v_t.tipo <> 'reparacion' then raise exception 'Solo los tickets de reparación tienen presupuesto.'; end if;
  if v_t.estado = 'cerrado' then raise exception 'El ticket está cerrado.'; end if;

  select * into v_eq from equipos_reparacion where ticket_id = p_ticket_id;
  if not found or coalesce(v_eq.presupuesto_estimado, 0) <= 0 then
    raise exception 'Cargá primero el presupuesto estimado en la ficha del equipo.';
  end if;

  select * into v_c from clientes where id = v_t.cliente_id;

  -- Un solo enlace vigente por ticket: los anteriores sin usar se anulan.
  update presupuesto_enlaces set expira_at = now()
  where ticket_id = p_ticket_id and usado_at is null and expira_at > now();

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into presupuesto_enlaces (ticket_id, token_hash, monto, expira_at, creado_por)
  values (p_ticket_id, encode(sha256(convert_to(v_token, 'utf8')), 'hex'),
          v_eq.presupuesto_estimado, v_expira, auth.uid());

  -- Vuelve a "sin respuesta" hasta que el cliente conteste.
  update equipos_reparacion set presupuesto_aprobado = null where ticket_id = p_ticket_id;

  v_url := v_base || '/aprobar/' || v_token;
  v_saludo := coalesce(nullif(v_c.contacto_nombre, ''), v_c.nombre);

  if v_c.notificar_email and v_c.email is not null then
    insert into notificaciones (ticket_id, canal, destinatario_tipo, destinatario_id, destinatario_contacto, asunto, mensaje)
    values (
      p_ticket_id, 'email', 'cliente', v_c.id, v_c.email,
      'Presupuesto de tu reparación ' || v_t.codigo,
      'Hola ' || v_saludo || E',\n\n' ||
      'Ya tenemos el presupuesto para la reparación de tu equipo (ticket ' || v_t.codigo || E'):\n' ||
      'Importe: Gs. ' || to_char(v_eq.presupuesto_estimado, 'FM999G999G999G999') || E'\n\n' ||
      E'Podés aprobarlo o rechazarlo desde este enlace, sin crear ninguna cuenta:\n' ||
      v_url || E'\n\n' ||
      'El enlace es personal y vence el ' || to_char(v_expira at time zone 'America/Asuncion', 'DD/MM/YYYY') || E'.\n\n' ||
      'JCG InfraTech'
    );
    v_email := true;
  end if;

  insert into ticket_eventos (ticket_id, autor_id, tipo, contenido)
  values (p_ticket_id, auth.uid(), 'sistema',
          'Se generó el enlace para que el cliente apruebe el presupuesto de Gs. ' ||
          to_char(v_eq.presupuesto_estimado, 'FM999G999G999G999') ||
          case when v_email then ' y se le envió por email.' else ' (sin email: se debe compartir el enlace manualmente).' end ||
          ' Vence el ' || to_char(v_expira at time zone 'America/Asuncion', 'DD/MM/YYYY') || '.');

  return jsonb_build_object('url', v_url, 'email_enviado', v_email, 'expira_at', v_expira);
end;
$$;

-- ---------- 2. Consultar un enlace (la usa la Edge Function pública) ----------
create or replace function obtener_presupuesto_enlace(p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e presupuesto_enlaces%rowtype;
  t tickets%rowtype;
  q equipos_reparacion%rowtype;
  c clientes%rowtype;
  v_estado text;
begin
  select * into e from presupuesto_enlaces where token_hash = p_hash;
  if not found then return jsonb_build_object('estado', 'invalido'); end if;

  select * into t from tickets where id = e.ticket_id;
  select * into q from equipos_reparacion where ticket_id = e.ticket_id;
  select * into c from clientes where id = t.cliente_id;

  v_estado := case
    when e.usado_at is not null and e.decision then 'aprobado'
    when e.usado_at is not null then 'rechazado'
    when e.expira_at <= now() or t.estado = 'cerrado' or q.presupuesto_estimado is distinct from e.monto then 'vencido'
    else 'pendiente'
  end;

  return jsonb_build_object(
    'estado', v_estado,
    'codigo', t.codigo,
    'cliente', c.nombre,
    'equipo', btrim(concat_ws(' ', q.marca, q.modelo)),
    'monto', e.monto,
    'expira_at', e.expira_at
  );
end;
$$;

-- ---------- 3. Registrar la decisión del cliente (Edge Function pública) ----------
create or replace function registrar_decision_presupuesto(p_hash text, p_decision boolean, p_comentario text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e presupuesto_enlaces%rowtype;
  t tickets%rowtype;
  q equipos_reparacion%rowtype;
  v_coment text := left(nullif(btrim(coalesce(p_comentario, '')), ''), 500);
  v_texto text;
begin
  if p_decision is null then return jsonb_build_object('resultado', 'invalido'); end if;

  select * into e from presupuesto_enlaces where token_hash = p_hash for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if e.usado_at is not null then return jsonb_build_object('resultado', 'usado'); end if;
  if e.expira_at <= now() then return jsonb_build_object('resultado', 'vencido'); end if;

  select * into t from tickets where id = e.ticket_id;
  select * into q from equipos_reparacion where ticket_id = e.ticket_id;
  if t.estado = 'cerrado' or q.presupuesto_estimado is distinct from e.monto then
    return jsonb_build_object('resultado', 'vencido');
  end if;

  update presupuesto_enlaces
  set usado_at = now(), decision = p_decision, comentario = v_coment
  where id = e.id;

  update equipos_reparacion set presupuesto_aprobado = p_decision where ticket_id = e.ticket_id;

  v_texto := 'El cliente ' || case when p_decision then 'APROBÓ' else 'RECHAZÓ' end ||
             ' el presupuesto de Gs. ' || to_char(e.monto, 'FM999G999G999G999') || ' desde el enlace.' ||
             coalesce(' Comentario del cliente: ' || v_coment, '');

  insert into ticket_eventos (ticket_id, autor_id, tipo, contenido)
  values (e.ticket_id, null, 'sistema', v_texto);

  -- Aviso por email a los técnicos asignados; si no hay ninguno, a los administradores.
  insert into notificaciones (ticket_id, canal, destinatario_tipo, destinatario_id, destinatario_contacto, asunto, mensaje)
  select e.ticket_id, 'email', 'tecnico', p.id, p.email,
         'Presupuesto ' || case when p_decision then 'aprobado' else 'rechazado' end || ' — ' || t.codigo,
         'Hola ' || p.nombre_completo || E',\n\n' || v_texto || E'\n\nTicket ' || t.codigo || ': ' || t.titulo
  from profiles p
  where p.activo and p.notificar_email and p.email is not null
    and (
      p.id in (select profile_id from ticket_tecnicos where ticket_id = e.ticket_id)
      or (p.rol = 'admin' and not exists (select 1 from ticket_tecnicos where ticket_id = e.ticket_id))
    );

  return jsonb_build_object('resultado', 'ok');
end;
$$;

-- ---------- Permisos de ejecución ----------
revoke execute on function generar_enlace_presupuesto(uuid) from public, anon;
grant  execute on function generar_enlace_presupuesto(uuid) to authenticated, service_role;

revoke execute on function obtener_presupuesto_enlace(text) from public, anon, authenticated;
grant  execute on function obtener_presupuesto_enlace(text) to service_role;

revoke execute on function registrar_decision_presupuesto(text, boolean, text) from public, anon, authenticated;
grant  execute on function registrar_decision_presupuesto(text, boolean, text) to service_role;
