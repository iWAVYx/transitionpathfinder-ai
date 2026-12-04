import { z } from "zod";
export const membershipSharingIntent = z.object({
  request_id: z.string().uuid(),
  expected_viewer_id: z.string().uuid(),
  student_id: z.string().uuid().nullable(),
  expected: z.record(z.string(), z.unknown()),
});
export function membershipSnapshot(row: Record<string, unknown>, kind: "guardian" | "team") {
  const keys =
    kind === "guardian"
      ? [
          "guardian_user_id",
          "guardian_email",
          "relationship",
          "is_primary",
          "verified",
          "updated_at",
        ]
      : [
          "member_user_id",
          "member_email",
          "role_on_team",
          "status",
          "organization_id",
          "updated_at",
        ];
  return Object.fromEntries(keys.map((key) => [key, row[key]]));
}
