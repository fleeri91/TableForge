// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "../lib/atg.fixture.json";
import type { AtgGame, AtgPart, AtgResult } from "../lib/atg";
import { AtgImportDialog } from "./AtgImportDialog";
import { readAtgParts } from "../lib/atgParts";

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

  // Picks a file through the dialog's hidden file input.
  async function pickFile(text: string) {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File([text], "v86.json", { type: "application/json" })],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
  }

  it("imports a valid picked file straight away", async () => {
    mount();
    const onConfirm = vi.fn<(game: AtgGame) => void>();
    const onOpenChange = vi.fn();
    render({ onConfirm, onOpenChange });
    await pickFile(JSON.stringify(fixture));
    expect(onConfirm.mock.calls[0][0].id).toBe("V86_2026-12-09_40_1");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows a picked file that can't be used, with its error", async () => {
    mount();
    const onConfirm = vi.fn();
    render({ onConfirm, validate: () => ({ ok: false, error: "Filen gäller en annan omgång." }) });
    await pickFile(JSON.stringify(fixture));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.querySelector("textarea")!.value).not.toBe("");
    expect(document.body.textContent).toContain("Filen gäller en annan omgång.");
  });

  it("has a live status line from the start, for screen readers", () => {
    mount();
    render();
    const status = document.querySelector('[role="status"]')!;
    expect(status).not.toBeNull();
    expect(status.textContent).toBe("");
  });

  it("names the text field and flags it when the text can't be used", () => {
    mount();
    render();
    const area = document.querySelector("textarea")!;
    expect(area.getAttribute("aria-label")).toBe("JSON från ATG");
    expect(area.getAttribute("aria-invalid")).toBe("false");
    paste("{}");
    expect(area.getAttribute("aria-invalid")).toBe("true");
  });

  it("ignores a file that finishes reading after the dialog closed", async () => {
    mount();
    const onConfirm = vi.fn();
    render({ onConfirm });
    let finish: (text: string) => void = () => {};
    const slowFile = { text: () => new Promise<string>((r) => (finish = r)) };
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [slowFile] });
    act(() => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    render({ onConfirm, open: false });
    await act(async () => finish(JSON.stringify(fixture)));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("passes the chosen parts on, and remembers them", () => {
    mount();
    localStorage.clear();
    const onConfirm = vi.fn<(game: AtgGame, parts: AtgPart[]) => void>();
    const validate = vi.fn<(game: AtgGame, parts: AtgPart[]) => AtgResult<unknown>>(ok);
    render({ onConfirm, validate });
    paste(JSON.stringify(fixture));
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => button("Trender").click());
    expect(button("Trender").getAttribute("aria-pressed")).toBe("false");
    act(() => button("Importera").click());
    expect(onConfirm.mock.calls[0][1]).toEqual(["scratched", "handicaps", "races"]);
    expect(validate.mock.calls.at(-1)![1]).toEqual(["scratched", "handicaps", "races"]);
    expect(readAtgParts()).toEqual(["scratched", "handicaps", "races"]);
    localStorage.clear();
  });

  it("takes an unchecked part off the table when updating", () => {
    mount();
    localStorage.clear();
    const onRemovePart = vi.fn<(part: AtgPart) => void>();
    render({ mode: "update", onRemovePart });
    act(() => button("Tillägg").click());
    expect(onRemovePart.mock.calls).toEqual([["handicaps"]]);
    act(() => button("Tillägg").click());
    expect(onRemovePart).toHaveBeenCalledTimes(1);
    localStorage.clear();
  });

  it("changes no table when unchecking while importing", () => {
    mount();
    localStorage.clear();
    const onRemovePart = vi.fn<(part: AtgPart) => void>();
    render({ onRemovePart });
    act(() => button("Tillägg").click());
    expect(onRemovePart).not.toHaveBeenCalled();
    localStorage.clear();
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
