import { memo } from "react";
import { Star } from "lucide-react";
import { MAX_ROWS, type Handicap, type Trend } from "./model";

interface TableCellProps {
  rowId: string;
  colId: string;
  width: number;
  height: number;
  isActive: boolean;
  /** Part of the Ctrl+click selection. */
  isSelected: boolean;
  isDisabled: boolean;
  isHovered: boolean;
  color: string | null;
  emojis: string[];
  topPicks: string[];
  handicap: Handicap | null;
  trend: Trend | null;
  isElite: boolean;
  isEliteTrainer: boolean;
  /** "Race, start number" — the cell's name for screen readers. */
  label: string;
  /** Row and column index, for arrow-key moves between cells. */
  rowIndex: number;
  colIndex: number;
  onOpenMenu: (
    e: React.SyntheticEvent<HTMLElement>,
    rowId: string,
    colId: string,
  ) => void;
}

// Memoized so that a change unrelated to this specific cell doesn't force
// it to re-render — only cells whose
// own props actually changed do. Relies on all callback props and the
// `emojis` array staying referentially stable when this cell's own data
// hasn't changed (see EMPTY_EMOJIS and the functional setState updates
// above).
export const TableCell = memo(function TableCell({
  rowId,
  colId,
  width,
  height,
  isActive,
  isSelected,
  isDisabled,
  isHovered,
  color,
  emojis,
  topPicks,
  handicap,
  trend,
  isElite,
  isEliteTrainer,
  label,
  rowIndex,
  colIndex,
  onOpenMenu,
}: TableCellProps) {
  const driver = isElite;
  const trainer = isEliteTrainer;

  // "Stjärnkusk · Stjärntränare" — read out with the cell's name and shown
  // on hover, since the corners themselves carry no text.
  const staffText = [
    driver && STAFF_BADGE.driver.name,
    trainer && STAFF_BADGE.trainer.name,
  ]
    .filter(Boolean)
    .join(" · ");

  // Arrow keys move focus to the neighboring cell; Enter or Space opens
  // this cell's menu, just like a click.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      onOpenMenu(e, rowId, colId);
      return;
    }
    const step: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const move = step[e.key];
    if (!move) return;
    e.preventDefault();
    const table = e.currentTarget.closest("[data-table-grid]");
    // Blank cells (no horse) aren't cells, so keep going past them. No row
    // or column runs longer than MAX_ROWS.
    for (let i = 1; i < MAX_ROWS; i++) {
      const next = table?.querySelector<HTMLElement>(
        `[data-cell="${rowIndex + move[0] * i}:${colIndex + move[1] * i}"]`,
      );
      if (next) {
        next.focus();
        return;
      }
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={staffText ? `${label}, ${staffText}` : label}
      title={staffText || undefined}
      data-cell={`${rowIndex}:${colIndex}`}
      onKeyDown={onKeyDown}
      className={[
        "relative shrink-0 border-r border-border/60 print:border-r-0 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--tf-accent) focus-visible:z-10",
        isSelected
          ? "ring-2 ring-inset ring-(--tf-accent) z-10 after:absolute after:inset-0 after:bg-(--tf-accent)/20 after:pointer-events-none"
          : "",
        isDisabled
          ? "bg-muted-foreground/40"
          : isActive
            ? "ring-2 ring-inset ring-(--tf-accent) z-10"
            : isHovered
              ? "bg-(--tf-accent)/10"
              : "",
      ].join(" ")}
      style={{
        width,
        height,
        backgroundColor: isDisabled ? undefined : (color ?? undefined),
      }}
      onContextMenu={(e) => onOpenMenu(e, rowId, colId)}
      onClick={(e) => onOpenMenu(e, rowId, colId)}
    >
      {/* Emoji overlay — nudged right when a driver/trainer corner is
          shown, so the corner never covers the first emoji. */}
      {!isDisabled && emojis.length > 0 && (
        <div
          className={[
            "absolute inset-0 flex items-center pr-2 gap-1 pointer-events-none overflow-hidden",
            driver || trainer ? "pl-4" : "pl-2",
          ].join(" ")}
          data-emoji-halo={color !== null || undefined}
        >
          {emojis.map((e) => (
            <span
              key={e}
              style={{ fontSize: 22 }}
              data-top-pick={topPicks.includes(e) || undefined}
            >
              <span data-emoji-glyph>{e}</span>
            </span>
          ))}
        </div>
      )}

      {/* Scratched marker */}
      {isDisabled && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
          <span className="font-display text-sm font-bold tracking-widest text-foreground/80 whitespace-nowrap">
            STRUKEN
          </span>
        </div>
      )}

      {/* Driver and trainer — folded corners, driver top-left and
          trainer bottom-left. */}
      {!isDisabled && driver && <StaffCorner kind="driver" />}
      {!isDisabled && trainer && <StaffCorner kind="trainer" />}

      {/* Form trend — a corner flag top-right for up, bottom-right for
          down, so its position alone reads as the direction. */}
      {!isDisabled && trend && (
        <span
          className={[
            "absolute right-0 size-3.5 pointer-events-none",
            trend === "up"
              ? "top-0 bg-emerald-600 [clip-path:polygon(0_0,100%_0,100%_100%)]"
              : "bottom-0 bg-red-600 [clip-path:polygon(100%_0,100%_100%,0_100%)]",
          ].join(" ")}
          title={trend === "up" ? "Trend uppåt" : "Trend nedåt"}
        />
      )}

      {/* Handicap badge — straddles the cell's top or bottom edge */}
      {handicap && (
        <div
          className={[
            "absolute inset-x-0 flex justify-center pointer-events-none z-20",
            handicap.position === "above"
              ? "top-0 -translate-y-1/2"
              : "bottom-0 translate-y-1/2",
          ].join(" ")}
        >
          <span className="w-full text-center bg-(--tf-accent) text-white font-display text-[10px] font-bold tabular-nums leading-none px-1.5 py-0.5 shadow-sm whitespace-nowrap">
            +{handicap.meters}m
          </span>
        </div>
      )}
    </div>
  );
});

// A driver or trainer corner. The driver folds into the top-left corner
// in gold, the trainer into the bottom-left in blue, as in the menu: a
// solid colored corner with one white star. At 22px
// the two corners never meet, even in a 44px row. Each carries a shadow
// along its edge (on the unclipped wrapper, since clip-path would cut it
// off) to lift it off any cell color, white and yellow included.
const STAFF_BADGE = {
  driver: {
    name: "Stjärnkusk",
    corner: "top-0",
    clip: "[clip-path:polygon(0_0,100%_0,0_100%)]",
    fill: "bg-linear-to-br from-amber-400 to-amber-600",
    edge: "top",
  },
  trainer: {
    name: "Stjärntränare",
    corner: "bottom-0",
    clip: "[clip-path:polygon(0_0,100%_100%,0_100%)]",
    fill: "bg-linear-to-tr from-sky-400 to-sky-600",
    edge: "bottom",
  },
} as const;

// The corner star's size and inset from both straight edges: it sits on
// the triangle's middle, and every point stays inside the slanted edge.
const STAFF_STAR = { size: 12, inset: 0.75 };

function StaffCorner({ kind }: { kind: "driver" | "trainer" }) {
  const style = STAFF_BADGE[kind];
  const star = STAFF_STAR;
  return (
    <span
      className={[
        "absolute left-0 pointer-events-none drop-shadow-[0_0_1.5px_rgb(0_0_0/0.6)]",
        style.corner,
      ].join(" ")}
    >
      <span className={["block size-[22px]", style.clip, style.fill].join(" ")}>
        <Star
          className="absolute fill-current text-white drop-shadow-[0_0_0.5px_rgb(0_0_0/0.5)]"
          style={{
            width: star.size,
            height: star.size,
            left: star.inset,
            [style.edge]: star.inset,
          }}
          strokeWidth={0}
        />
      </span>
    </span>
  );
}
