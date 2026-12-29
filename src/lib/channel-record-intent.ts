import { z } from "zod";
const identity = z
  .object({
    request_id: z.string().uuid(),
    channel_id: z.string().uuid(),
    message_id: z.string().uuid(),
    expected_student_id: z.string().uuid().nullable(),
  })
  .strict();
export type PendingChannelRecord = z.infer<typeof identity>;
const key = (actor: string, channel: string) => `tf:channel-record:${actor}:${channel}`;
export function pendingChannelRecord(actor: string, channel: string): PendingChannelRecord | null {
  const raw = sessionStorage.getItem(key(actor, channel));
  return raw ? identity.parse(JSON.parse(raw)) : null;
}
export function beginChannelRecord(
  actor: string,
  context: Omit<PendingChannelRecord, "request_id">,
) {
  if (pendingChannelRecord(actor, context.channel_id))
    throw Error("Check the earlier record before creating another.");
  const value = identity.parse({ ...context, request_id: crypto.randomUUID() }),
    raw = JSON.stringify(value);
  sessionStorage.setItem(key(actor, context.channel_id), raw);
  if (sessionStorage.getItem(key(actor, context.channel_id)) !== raw)
    throw Error("This browser cannot track the request safely.");
  return value;
}
export function confirmChannelRecord(actor: string, expected: PendingChannelRecord) {
  const value = pendingChannelRecord(actor, expected.channel_id);
  if (
    !value ||
    Object.entries(expected).some(([k, v]) => value[k as keyof PendingChannelRecord] !== v)
  )
    throw Error("Record identity changed.");
  sessionStorage.removeItem(key(actor, expected.channel_id));
  if (sessionStorage.getItem(key(actor, expected.channel_id)) !== null)
    throw Error("The earlier request still needs review.");
}
