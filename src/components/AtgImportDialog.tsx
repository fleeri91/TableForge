import { useEffect, useRef, useState } from "react";
import { FileJson } from "lucide-react";
import {
  describeAtgGame,
  parseAtgText,
  type AtgGame,
  type AtgResult,
} from "../lib/atg";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

// Paste ATG's game JSON (or pick a file, which fills the same field) to
// import a round or update the open table. A live line under the field
// says what was pasted, or why it can't be used.
export function AtgImportDialog({
  open,
  onOpenChange,
  mode,
  validate,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "import" | "update";
  // Extra check after parsing, e.g. "another round" for an update.
  validate: (game: AtgGame) => AtgResult<unknown>;
  onConfirm: (game: AtgGame) => void;
}) {
  const [text, setText] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  // Text is cleared, and the mode taken, when the dialog opens — not when it
  // closes, so it doesn't change while fading out.
  const [wasOpen, setWasOpen] = useState(open);
  const [shownMode, setShownMode] = useState(mode);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setText("");
  }
  if (open && mode !== shownMode) setShownMode(mode);

  // Read by a file pick that finishes after the dialog closed.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const parsed = text.trim() === "" ? null : parseAtgText(text);
  const checked = parsed?.ok ? validate(parsed.value) : parsed;
  const game = parsed?.ok && checked?.ok ? parsed.value : null;

  const close = (next: boolean) => onOpenChange(next);

  // A picked file that can be used goes straight through; one that can't
  // lands in the field, with its error under it.
  const pickFile = async (file: File) => {
    const fileText = await file.text();
    if (!openRef.current) return;
    const read = parseAtgText(fileText);
    if (read.ok && validate(read.value).ok) {
      onConfirm(read.value);
      close(false);
    } else {
      setText(fileText);
    }
  };

  const action = shownMode === "import" ? "Importera" : "Uppdatera";

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md border-t-[3px] border-t-primary">
        <DialogHeader>
          <DialogTitle className="font-display font-bold">
            {action} från ATG
          </DialogTitle>
          <DialogDescription>
            Klistra in JSON från ATG, eller välj en fil.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          autoFocus
          spellCheck={false}
          placeholder={'{"@type":".Game","id":"V86_…'}
          aria-label="JSON från ATG"
          aria-invalid={checked !== null && !game}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-32 field-sizing-fixed resize-none font-mono text-xs"
        />

        {/* Always there, so screen readers announce when its text changes. */}
        <p
          role="status"
          className={[
            "text-sm empty:hidden",
            game ? "text-foreground" : "text-destructive",
          ].join(" ")}
        >
          {game ? `✓ ${describeAtgGame(game)}` : checked && !checked.ok ? checked.error : null}
        </p>

        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            // Cleared so picking the same file again still fires.
            e.target.value = "";
            if (file) await pickFile(file);
          }}
        />

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <FileJson />
            Välj fil…
          </Button>
          <div className="flex gap-2 justify-end">
            <DialogClose render={<Button variant="outline" />}>Avbryt</DialogClose>
            <Button
              disabled={!game}
              onClick={() => {
                if (!game) return;
                onConfirm(game);
                close(false);
              }}
            >
              {action}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
