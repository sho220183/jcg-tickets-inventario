-- =========================================
-- Migración 042 — HOTFIX de la 040
--
-- La 040 leía NEW.tipo dentro de un "if ... and ..." en bloquear_si_ticket_cerrado().
-- PL/pgSQL no garantiza cortocircuito, y esa función también la usan otras tablas que
-- NO tienen la columna "tipo" (equipos_reparacion, ticket_tecnicos, ticket_fotos,
-- ticket_inventario, ticket_checklist_items, ticket_procedimientos, inventario_movimientos),
-- así que fallaba con: record "new" has no field "tipo".
-- Solución: IFs anidados (solo se toca NEW.tipo cuando la tabla es ticket_eventos).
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

  -- Reabrir un ticket cerrado: el trigger de tickets registra el cambio de estado cuando el
  -- ticket aún figura como cerrado. Solo ese evento, generado desde otro trigger.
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
