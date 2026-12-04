import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ value: false, cleanup: undefined as (() => void) | undefined }));
vi.mock("react", () => ({
  useState: (initial: boolean) => { state.value = initial; return [initial, (value: boolean) => { state.value = value; }]; },
  useEffect: (effect: () => () => void) => { state.cleanup = effect(); },
  useCallback: (callback: unknown) => callback,
}));
import { useModelLatestPreference } from "../../src/components/ModelLatestToggle";

afterEach(() => { state.cleanup?.(); vi.unstubAllGlobals(); });

it.each([["true", true], ["false", false], [null, false]] as const)("reads stored preference %s", (stored, expected) => {
  const getItem = vi.fn(() => stored);
  const listeners = new Map<string, () => void>();
  vi.stubGlobal("localStorage", { getItem });
  vi.stubGlobal("window", {
    addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  });
  useModelLatestPreference();
  expect(getItem).toHaveBeenCalledWith("aads_model_show_previous_v1");
  expect(state.value).toBe(expected);
  expect(listeners.has("aads-model-latest-preference")).toBe(true);
  expect(listeners.has("storage")).toBe(true);
});
