import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HeaderAccount } from "../../src/components/Header";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("header account", () => {
  it("renders the account attribute only when an email is available", () => {
    const html = renderToStaticMarkup(<HeaderAccount email="ceo@example.com" />);
    expect(html).toContain('data-account="ceo@example.com"');
    expect(html).toContain("ceo@example.com");
    expect(renderToStaticMarkup(<HeaderAccount email={null} />)).toBe("");
  });
});
