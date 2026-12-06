// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "../lib/atg.fixture.json";
import type { AtgGame, AtgResult } from "../lib/atg";
import { AtgImportDialog } from "./AtgImportDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ok = (): AtgResult<unknown> => ({ ok: true, value: null });

let root: Root;
function render(props: Partial<Parameters<typeof AtgImportDialog>[0]> = {}) {
  const all = {
    open: true,
    onOpenChange: vi.fn(),
    mode: "import" as const,
    validate: ok,
    onConfirm: vi.fn(),
    ...props,
  };
  act(() => root.render(<AtgImportDialog {...all} />));
  return all;
}

function paste(text: string) {
  const area = document.querySelector("textarea")!;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setValue.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;

describe("AtgImportDialog", () => {
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
  });
  const mount = () => (root = createRoot(document.body.appendChild(document.createElement("div"))));

  it("shows what was pasted and enables Importera", () => {
    mount();
    const onConfirm = vi.fn<(game: AtgGame) => void>();
    render({ onConfirm });
    paste(JSON.stringify(fixture));
    expect(document.body.textContent).toContain("V86 · 8 lopp · 9 dec Jägersro/Solvalla");
    expect(button("Importera").disabled).toBe(false);
    act(() => button("Importera").click());
    expect(onConfirm.mock.calls[0][0].id).toBe("V86_2026-12-09_40_1");
  });

  it("shows the error and disables the button", () => {
    mount();
    render();
    paste("{}");
    expect(document.body.textContent).toContain("Filen kunde inte läsas som en ATG-omgång.");
    expect(button("Importera").disabled).toBe(true);
  });

  it("shows the validate error", () => {
    mount();
    render({ validate: () => ({ ok: false, error: "Filen gäller en annan omgång." }) });
    paste(JSON.stringify(fixture));
    expect(document.body.textContent).toContain("Filen gäller en annan omgång.");
    expect(button("Importera").disabled).toBe(true);
  });

  it("says Uppdatera in update mode", () => {
    mount();
    render({ mode: "update" });
    expect(document.body.textContent).toContain("Uppdatera från ATG");
    expect(button("Uppdatera")).toBeDefined();
  });

  it("starts empty when reopened", () => {
    mount();
    const props = render();
    paste("{}");
    act(() => button("Avbryt").click());
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    render({ open: false });
    render({ open: true });
    expect(document.querySelector("textarea")!.value).toBe("");
  });
});
