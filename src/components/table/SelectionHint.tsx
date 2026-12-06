import { X } from "lucide-react";

// The floating pill shown while cells are Ctrl+click selected and no menu
// is open.
export function SelectionHint({
  count,
  onClear,
}: {
  count: number;
  onClear: () => void;
}) {
  return (
    <div
      data-selection-hint
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full border border-(--tf-border) bg-card px-4 py-2 text-sm shadow-lg print:hidden animate-in fade-in slide-in-from-bottom-2"
    >
      <span className="font-display font-bold tabular-nums">
        {count} {count === 1 ? "cell" : "celler"}
      </span>
      <span className="text-muted-foreground">
        {count === 1
          ? "· Ctrl+klicka fler celler"
          : "· Klicka på en markerad cell för att redigera"}
      </span>
      <button
        type="button"
        aria-label="Avmarkera"
        title="Avmarkera (Esc)"
        className="-mr-1.5 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={onClear}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
