-- =========================================
-- Migración 040: arreglo de "reabrir un ticket cerrado" (Sprint 13, bloque B)
--
-- Problema: al cambiar el estado de un ticket cerrado, el trigger de tickets
-- inserta el evento "cambio_estado" mientras el ticket aún figura como cerrado,
-- y bloquear_si_ticket_cerrado() lo rechazaba -> reabrir era imposible.
--
-- Solución: se permite SOLO ese evento (cambio_estado desde 'cerrado') cuando se
-- inserta desde otro trigger (pg_trigger_depth() > 1). Una nota, o un evento
-- "cambio_estado" insertado a mano desde el panel (profundidad 1), siguen bloqueados.
-- =========================================

create or replace function bloquear_si_ticket_cerrado()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_ticket_id uuid;
  estado_ticket ticket_estado;
begin
  if TG_OP = 'DELETE' then
    v_ticket_id := old.ticket_id;
  else
    v_ticket_id := new.ticket_id;
  end if;

  -- inventario_movimientos permite ticket_id nulo (movimientos generales de depósito).
  if v_ticket_id is null then
    return coalesce(new, old);
  end if;

  -- IFs anidados: NEW.tipo solo existe en ticket_eventos (ver hotfix 042).
  if TG_TABLE_NAME = 'ticket_eventos' and TG_OP = 'INSERT' then
    if new.tipo = 'cambio_estado' and new.estado_anterior = 'cerrado' and pg_trigger_depth() > 1 then
      return new;
    end if;
  end if;

  select estado into estado_ticket from tickets where id = v_ticket_id;

  if estado_ticket = 'cerrado' then
    raise exception 'Este ticket está cerrado. Reabrilo (cambiando su estado) antes de modificarlo.';
  end if;

  return coalesce(new, old);
end;
$$;
