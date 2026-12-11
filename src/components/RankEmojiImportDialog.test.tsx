// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RankEmojiImportDialog } from "./RankEmojiImportDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RANKING = "A:\n\n8, 2\n\nB:\n\n4, 10, 9, 5, 12, 1\n\nC:\n\n6, 3, 7, 11";

let root: Root;
function render() {
  const onImport = vi.fn();
  act(() =>
    root.render(
      <RankEmojiImportDialog
        open
        onOpenChange={vi.fn()}
        races={[
          { id: "r1", name: "Lopp 1", scratched: [] },
          { id: "r2", name: "Lopp 2", scratched: [2] },
        ]}
        rowCount={15}
        accentVars={{}}
        onImport={onImport}
      />,
    ),
  );
  return onImport;
}

function paste(index: number, text: string) {
  const area = document.querySelectorAll("textarea")[index];
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setValue.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const button = (match: (text: string) => boolean) =>
  [...document.querySelectorAll("button")].find((b) => match(b.textContent?.trim() ?? ""))!;
const importButton = () => button((t) => t.startsWith("Importera"));
const click = (el: HTMLElement) => act(() => el.click());

describe("RankEmojiImportDialog", () => {
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
  });
  const mount = () => (root = createRoot(document.body.appendChild(document.createElement("div"))));

  it("needs an emoji before importing", () => {
    mount();
    render();
    paste(0, RANKING);
    expect(importButton().disabled).toBe(true);
  });

  it("imports half of each ranking, less scratched, with the chosen emoji", () => {
    mount();
    const onImport = render();
    click(document.querySelector<HTMLElement>('[aria-label="Bi"]')!);
    paste(0, RANKING);
    paste(1, RANKING);
    expect(document.body.textContent).toContain("8, 2, 4, 10, 9, 5 (6 st)");
    expect(document.body.textContent).toContain("8, 4, 10, 9, 5 (5 st)");
    click(importButton());
    expect(onImport).toHaveBeenCalledWith("🐝", [
      { raceId: "r1", startNumbers: [8, 2, 4, 10, 9, 5] },
      { raceId: "r2", startNumbers: [8, 4, 10, 9, 5] },
    ]);
  });

  it("leaves races with an empty field out", () => {
    mount();
    const onImport = render();
    click(document.querySelector<HTMLElement>('[aria-label="Anka"]')!);
    paste(1, "3, 1, 4, 5");
    click(importButton());
    expect(onImport).toHaveBeenCalledWith("🦆", [{ raceId: "r2", startNumbers: [3, 1] }]);
  });
});
