import { useState } from "react";
import { CELL_EMOJIS } from "../config/cellEmojis";
import { parseRankNumbers, pickRankedStarts } from "../lib/rankImport";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export interface RankEmojiImport {
  raceId: string;
  // Start numbers to get the emoji, in ranking order.
  startNumbers: number[];
}

// A dialog for putting one tipster's emoji on the top half of their ranking,
// pasted as plain text per race ("A: 8, 2  B: 4, 10, …"). Only the order of
// the numbers matters; tier letters are ignored. Each race gets half its
// ranking's highest number, less scratched horses, rounded down.
export function RankEmojiImportDialog({
  open,
  onOpenChange,
  races,
  rowCount,
  accentVars,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // `scratched`: the race's start numbers that are scratched or have no horse.
  races: { id: string; name: string; scratched: number[] }[];
  // Start numbers above this have no row in the table and are skipped.
  rowCount: number;
  accentVars: React.CSSProperties;
  onImport: (emoji: string, imports: RankEmojiImport[]) => void;
}) {
  const [emoji, setEmoji] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});

  const planned = races.map((race) => {
    const text = texts[race.id] ?? "";
    return {
      ...race,
      text,
      picks: pickRankedStarts(parseRankNumbers(text), race.scratched, rowCount),
    };
  });
  const imports: RankEmojiImport[] = planned.flatMap((p) =>
    p.picks.length > 0 ? [{ raceId: p.id, startNumbers: p.picks }] : [],
  );
  const startCount = imports.reduce((n, r) => n + r.startNumbers.length, 0);

  const close = (next: boolean) => {
    if (!next) setTexts({});
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="sm:max-w-lg border-t-[3px] border-t-(--tf-accent)"
        style={accentVars}
      >
        <DialogHeader>
          <DialogTitle className="font-display font-bold">
            Importera rank
          </DialogTitle>
          <DialogDescription>
            Klistra in en rank per lopp. Bokstäverna spelar ingen roll, bara
            ordningen på numren. Halva ranken (högsta numret minus strukna,
            avrundat nedåt) får vald emoji.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Emoji
          </p>
          {/* Single choice that can't be cleared: clicking the selected
              emoji again keeps it. */}
          <ToggleGroup
            aria-label="Emoji"
            spacing={1.5}
            className="flex-wrap"
            value={emoji ? [emoji] : []}
            onValueChange={([next]) => next !== undefined && setEmoji(next)}
          >
            {CELL_EMOJIS.map((e) => (
              <ToggleGroupItem
                key={e.value}
                value={e.value}
                title={e.label}
                aria-label={e.label}
                className="p-4 w-6 h-6 min-w-0 rounded-lg text-[24px] leading-none transition-colors hover:bg-accent aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary"
              >
                {e.value}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto pr-1">
          {planned.map((p) => (
            <div key={p.id} className="flex flex-col gap-1">
              <label
                htmlFor={`rank-${p.id}`}
                className="font-display text-xs font-semibold text-muted-foreground"
              >
                {p.name}
                {p.text.trim() !== "" && (
                  <span className="font-normal">
                    {" "}
                    → {p.picks.length > 0 ? p.picks.join(", ") : "inga hästar"}{" "}
                    ({p.picks.length} st)
                  </span>
                )}
              </label>
              <Textarea
                id={`rank-${p.id}`}
                spellCheck={false}
                placeholder="A: 8, 2  B: 4, 10, 9 …"
                value={p.text}
                onChange={(e) =>
                  setTexts((prev) => ({ ...prev, [p.id]: e.target.value }))
                }
                className="min-h-0 h-14 field-sizing-fixed resize-none font-mono text-xs"
              />
            </div>
          ))}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Avbryt</DialogClose>
          <Button
            disabled={emoji === null || startCount === 0}
            onClick={() => {
              if (emoji === null) return;
              onImport(emoji, imports);
              close(false);
            }}
          >
            Importera{" "}
            {imports.length > 1 ? `${imports.length} lopp` : startCount > 0 ? startCount : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
