import { useRef, useState } from "react";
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

  const parsed = text.trim() === "" ? null : parseAtgText(text);
  const checked = parsed?.ok ? validate(parsed.value) : parsed;
  const game = parsed?.ok && checked?.ok ? parsed.value : null;

  const close = (next: boolean) => {
    if (!next) setText("");
    onOpenChange(next);
  };

  const action = mode === "import" ? "Importera" : "Uppdatera";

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
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-32 field-sizing-fixed resize-none font-mono text-xs"
        />

        {checked && (
          <p
            role="status"
            className={[
              "text-sm",
              game ? "text-foreground" : "text-destructive",
            ].join(" ")}
          >
            {game ? `✓ ${describeAtgGame(game)}` : !checked.ok && checked.error}
          </p>
        )}

        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            // Cleared so picking the same file again still fires.
            e.target.value = "";
            if (file) setText(await file.text());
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
