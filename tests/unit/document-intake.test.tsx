// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useDocumentIntake } from "@/hooks/use-document-intake";

const check = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/documents.functions", () => ({ checkDocumentIntake: check }));
afterEach(() => {
  cleanup();
  check.mockReset();
});

it("does not request availability while signed out or outside the staging gate", () => {
  const { result } = renderHook(() => useDocumentIntake(null));
  expect(result.current).toBe(false);
  expect(check).not.toHaveBeenCalled();
});

it("ignores an older open response after a newer pause, even on the same account", async () => {
  let release!: (value: boolean) => void;
  check
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce(false);
  const { result } = renderHook(() => useDocumentIntake("family"));
  expect(result.current).toBe(false);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  await act(async () => release(true));
  expect(check).toHaveBeenCalledTimes(2);
  expect(result.current).toBe(false);
});

it("drops a late answer on account change and removes the listener on departure", async () => {
  let release!: (value: boolean) => void;
  check
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce(false);
  const { result, rerender, unmount } = renderHook((user) => useDocumentIntake(user), {
    initialProps: "family",
  });
  rerender("educator");
  await act(async () => release(true));
  expect(result.current).toBe(false);
  expect(check).toHaveBeenLastCalledWith({ data: { expected_viewer_id: "educator" } });
  unmount();
  window.dispatchEvent(new Event("focus"));
  expect(check).toHaveBeenCalledTimes(2);
});

it("closes on a failed focus check and opens again only after an explicit true response", async () => {
  check
    .mockResolvedValueOnce(true)
    .mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce("true")
    .mockResolvedValueOnce(true);
  const { result } = renderHook(() => useDocumentIntake("student"));
  await waitFor(() => expect(result.current).toBe(true));
  for (const expected of [false, false, true]) {
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(result.current).toBe(expected);
  }
});
