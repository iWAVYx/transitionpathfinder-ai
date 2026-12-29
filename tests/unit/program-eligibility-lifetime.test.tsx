// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
const state = vi.hoisted(() => ({
  user: { id: "actor" } as { id: string } | null,
  fetch: vi.fn(),
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => state.fetch }));
vi.mock("@/lib/bridgeforward.functions", () => ({ getProgramEligibility: {} }));
import { useProgramEligibility } from "@/hooks/use-program-eligibility";
afterEach(() => {
  state.user = { id: "actor" };
  state.fetch.mockReset();
});
const eligible = { hasMiddleSchoolStudent: true, isPartner: false };
it("sends the initiating account and exposes real failures with explicit retry", async () => {
  state.fetch.mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(eligible);
  const { result } = renderHook(() => useProgramEligibility());
  await waitFor(() => expect(result.current.error).toBe(true));
  expect(result.current.eligibility).toBeNull();
  act(() => result.current.retry());
  expect(result.current.error).toBe(false);
  await waitFor(() => expect(result.current.eligibility).toEqual(eligible));
  expect(state.fetch).toHaveBeenCalledTimes(2);
  expect(state.fetch).toHaveBeenCalledWith({ data: { expected_viewer_id: "actor" } });
});
it("hides the previous account immediately and ignores its late response", async () => {
  let finish!: (v: any) => void;
  state.fetch
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    )
    .mockResolvedValueOnce({ hasMiddleSchoolStudent: false, isPartner: true });
  const { result, rerender } = renderHook(() => useProgramEligibility());
  state.user = { id: "other" };
  rerender();
  expect(result.current.eligibility).toBeNull();
  await waitFor(() => expect(result.current.eligibility?.isPartner).toBe(true));
  await act(async () => finish(eligible));
  expect(result.current.eligibility?.isPartner).toBe(true);
});
it("signing out hides the loaded program result and makes no guest request", async () => {
  state.fetch.mockResolvedValue(eligible);
  const { result, rerender } = renderHook(() => useProgramEligibility());
  await waitFor(() => expect(result.current.eligibility).toEqual(eligible));
  state.user = null;
  rerender();
  expect(result.current.eligibility).toBeNull();
  expect(state.fetch).toHaveBeenCalledTimes(1);
});
