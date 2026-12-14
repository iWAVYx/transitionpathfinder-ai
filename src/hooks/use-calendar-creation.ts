import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { toast } from "sonner";
import {
  type CalendarCreationFields,
  createCalendarEvent,
  checkCalendarCreation,
} from "@/lib/calendar.functions";
import { usePlanningLifetime } from "./use-planning-lifetime";

const marker = z.object({ id: z.string().uuid(), student_id: z.string().nullable() }).strict();
type Marker = z.infer<typeof marker>;
function read(key: string) {
  const raw = sessionStorage.getItem(key);
  return raw === null ? null : marker.parse(JSON.parse(raw));
}
function same(key: string, intent: Marker) {
  const stored = read(key);
  return stored?.id === intent.id && stored.student_id === intent.student_id;
}
function clear(key: string, intent: Marker) {
  if (!same(key, intent)) throw Error();
  sessionStorage.removeItem(key);
  if (read(key) !== null) throw Error();
}
export function useCalendarCreation(scope: string | null) {
  const life = usePlanningLifetime(scope ?? undefined);
  const actor = life.viewerId;
  const key = "tf:calendar-create:" + JSON.stringify([actor, scope]);
  const send = useServerFn(createCalendarEvent);
  const check = useServerFn(checkCalendarCreation);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [, refresh] = useState(0);
  let pending: Marker | null = null;
  let unavailable = false;
  try {
    if (actor) pending = read(key);
  } catch {
    unavailable = true;
  }
  async function create(input: CalendarCreationFields) {
    if (!actor || !life.current() || lock.current) throw Error("Please wait for the current save.");
    lock.current = true;
    setBusy(true);
    try {
      if (read(key)) throw Error();
      const intent = { id: crypto.randomUUID(), student_id: input.student_id ?? null };
      sessionStorage.setItem(key, JSON.stringify(intent));
      if (!same(key, intent)) throw Error();
      const result = await send({
        data: { ...input, request_id: intent.id, expected_viewer_id: actor },
      });
      if (!life.current()) return false;
      if (
        result.operation !== "create" ||
        result.ok !== true ||
        result.actor_id !== actor ||
        result.request_id !== intent.id ||
        result.student_id !== intent.student_id ||
        !z.string().uuid().safeParse(result.id).success
      )
        throw Error();
      clear(key, intent);
      return true;
    } catch {
      if (!life.current()) return false;
      throw Error("We couldn’t confirm the event. Check the earlier save before adding it again.");
    } finally {
      lock.current = false;
      if (life.current()) {
        setBusy(false);
        refresh((n) => n + 1);
      }
    }
  }
  async function recover() {
    if (!actor || !pending || lock.current || !life.current()) return false;
    lock.current = true;
    setBusy(true);
    try {
      if (!same(key, pending)) throw Error();
      const result = await check({ data: { ...pending, expected_viewer_id: actor } });
      if (!life.current()) return false;
      if (
        result.operation !== "check" ||
        result.id !== pending.id ||
        result.student_id !== pending.student_id ||
        result.actor_id !== actor ||
        !result.state ||
        !["saved", "removed", "cancelled"].includes(result.state)
      )
        throw Error();
      clear(key, pending);
      toast.success(
        result.state === "saved"
          ? "The event was saved."
          : result.state === "removed"
            ? "The event was saved and later removed."
            : "The earlier event was not saved. You can try again.",
      );
      return true;
    } catch {
      if (life.current())
        toast.error("We couldn’t check the event. Please check again before adding it.");
      return false;
    } finally {
      lock.current = false;
      if (life.current()) setBusy(false);
    }
  }
  return { create, recover, pending: !!pending, unavailable, busy };
}
