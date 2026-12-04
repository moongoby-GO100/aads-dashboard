import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// Render the loaded settings panel in the server renderer, where effects do not run.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === true ? false : initial) };
});
vi.mock("@/components/ModelLatestToggle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ModelLatestToggle")>();
  return { ...actual, useModelLatestPreference: () => [localStorage.getItem("aads_model_show_previous_v1") === "true", () => {}] };
});
vi.mock("@/lib/modelRegistry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/modelRegistry")>();
  return { ...actual, useModelRegistry: () => ({
    rows: [
      { provider: "anthropic", model_id: "latest", display_name: "최신 모델", is_latest: true, is_executable: true },
      { provider: "anthropic", model_id: "old", display_name: "이전 모델 항목", is_latest: false, is_executable: true },
    ], status: "ready", retry: () => {},
  }) };
});

import ModelSelector, { ChatModelSelector } from "../../src/components/chat/ModelSelector";
import ChatModelOrderPanel from "../../src/components/settings/ChatModelOrderPanel";

const noop = () => {};
function storage(value: string | null) {
  vi.stubGlobal("localStorage", { getItem: () => value });
}
afterEach(() => vi.unstubAllGlobals());

describe("previous model visibility belongs to settings", () => {
  it("does not render the control in either chat selector or the chat page", () => {
    storage(null);
    for (const component of [<ChatModelSelector key="chat" value="latest" onChange={noop} />, <ModelSelector key="full" value="latest" onChange={noop} />]) {
      expect(renderToStaticMarkup(component)).not.toContain("이전 모델 보기");
    }
    const page = readFileSync("src/app/chat/page.tsx", "utf8");
    expect(page).not.toMatch(/<ModelLatestToggle\b/);
    expect(page).toContain("useModelLatestPreference()");
  });

  it.each([["true", true], ["false", false], [null, false]] as const)("applies the stored preference %s to both selectors", (value, shown) => {
    storage(value);
    for (const Selector of [ChatModelSelector, ModelSelector]) {
      expect(renderToStaticMarkup(<Selector value="latest" onChange={noop} />).includes("이전 모델 항목")).toBe(shown);
      expect(renderToStaticMarkup(<Selector value="old" onChange={noop} />)).toContain("이전 모델 항목");
    }
  });

  it("keeps the control and explanatory text in the settings panel", () => {
    storage(null);
    const html = renderToStaticMarkup(<ChatModelOrderPanel />);
    expect(html).toContain("이전 모델 보기");
    expect(html).toContain("채팅 모델 목록에도 같은 설정이 적용됩니다.");
  });
});
