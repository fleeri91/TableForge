import { Star, TrendingDown, TrendingUp, X } from "lucide-react";
import { CELL_COLORS } from "../../config/cellColors";
import { CELL_EMOJIS } from "../../config/cellEmojis";
import { POINTS } from "../../lib/ranking";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import type { Handicap, HandicapPosition, Trend } from "./model";
import { useIsMobile } from "../../hooks/useIsMobile";

export interface MenuItem {
  label?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  colorPicker?: {
    // undefined: several cells with different colors, so none is shown
    // as picked.
    active: string | null | undefined;
    onSelect: (color: string | null) => void;
  };
  emojiPicker?: {
    active: string[];
    onToggle: (emoji: string) => void;
    // The emojis in this cell marked as their column's top pick. Left out
    // when editing several cells at once.
    topPicks?: string[];
    onToggleTopPick?: (emoji: string) => void;
  };
  handicapPicker?: {
    active: Handicap | null;
    onSet: (meters: number, position: HandicapPosition) => void;
    onClear: () => void;
  };
  trendPicker?: {
    active: Trend | null;
    onSelect: (trend: Trend | null) => void;
  };
  // Star driver and star trainer, two on/off buttons side by side.
  staffPicker?: {
    driver: boolean;
    onDriver: (on: boolean) => void;
    trainer: boolean;
    onTrainer: (on: boolean) => void;
  };
  // A labeled on/off switch row, styled like the picker sections above it.
  toggle?: {
    label: string;
    checked: boolean;
    onToggle: () => void;
    // While checked, every other item in the menu is disabled.
    locksMenu?: boolean;
  };
}

const HANDICAP_PRESETS = [20, 40, 60, 80];
// The color picker's "no color" option, as a ToggleGroup value.
const NO_COLOR = "none";
// The "Kusk & tränare" picker's buttons, in order.
const STAFF_OPTIONS: {
  key: "driver" | "trainer";
  label: string;
  points: number;
}[] = [
  { key: "driver", label: "Stjärnkusk", points: POINTS.elite },
  { key: "trainer", label: "Stjärntränare", points: POINTS.eliteTrainer },
];
const TRENDS: { value: Trend; label: string }[] = [
  { value: "up", label: "Uppåt" },
  { value: "down", label: "Nedåt" },
];

export function ContextMenu({
  anchor,
  accentVars,
  onClose,
  items,
  title = "Cellalternativ",
}: {
  anchor: HTMLElement;
  accentVars: React.CSSProperties;
  onClose: () => void;
  items: MenuItem[];
  /** Heading of the mobile sheet (and of the desktop menu, when not the default). */
  title?: string;
}) {
  const isMobile = useIsMobile();

  // On desktop this is a DropdownMenu anchored beside the cell, which flips
  // and shifts itself to stay inside the viewport. On a narrow phone
  // viewport a small popup tacked onto the edge of a cell is awkward to hit
  // with a thumb, so below the `sm` breakpoint it renders as a full-width
  // bottom sheet instead (see the `isMobile` branch below). The sheet isn't
  // a menu, so toggles, actions and dividers render as plain controls there
  // and as DropdownMenu items on desktop; the picker sections are the same
  // in both.

  const locked = items.some(
    (item) => item.toggle?.locksMenu && item.toggle.checked,
  );

  const renderItem = (item: MenuItem, i: number, isLocked: boolean) => {
    // The pickers are ToggleGroups: arrow keys move between options, and each
    // option reports its pressed state. The single-choice ones clear when the
    // selected option is clicked again (the group's value becomes empty).
    if (item.colorPicker) {
      const { active, onSelect } = item.colorPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Cellfärg
          </p>
          <ToggleGroup
            aria-label="Cellfärg"
            spacing={1.5}
            className="flex-wrap"
            value={active === undefined ? [] : [active ?? NO_COLOR]}
            onValueChange={([next]) =>
              onSelect(next === undefined || next === NO_COLOR ? null : next)
            }
          >
            <ToggleGroupItem
              value={NO_COLOR}
              title="Ingen färg"
              aria-label="Ingen färg"
              className="size-8 min-w-0 p-0 rounded-full border-2 border-border bg-background hover:bg-background hover:scale-110 transition-transform aria-pressed:bg-background aria-pressed:border-primary aria-pressed:scale-110"
            >
              <X className="size-2.5 text-muted-foreground" />
            </ToggleGroupItem>
            {CELL_COLORS.map((c) => (
              <ToggleGroupItem
                key={c.value}
                value={c.value}
                title={c.label}
                aria-label={c.label}
                className="size-8 min-w-0 p-0 rounded-full border-2 border-transparent hover:border-muted-foreground hover:scale-110 transition-transform aria-pressed:border-primary aria-pressed:scale-110"
                style={{ backgroundColor: c.value }}
              />
            ))}
          </ToggleGroup>
        </div>
      );
    }

    if (item.emojiPicker) {
      // Each button's ::before pads its hit area by 5px, so the whole row
      // (and a margin around it) is tappable without enlarging the visible
      // buttons. Neighbors' pads overlap in the 6px gap; the later one wins.
      const { active, onToggle, topPicks, onToggleTopPick } = item.emojiPicker;
      const emojiClass =
        "relative p-4 w-6 h-6 min-w-0 rounded-lg text-[24px] leading-none transition-colors before:absolute before:-inset-[5px] before:content-[''] hover:bg-accent aria-pressed:bg-accent aria-pressed:ring-1";
      return (
        <div key={i} className="px-3 pt-2 pb-2.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Emojis
          </p>
          <ToggleGroup
            aria-label="Emojis"
            multiple
            spacing={1.5}
            className="flex-wrap"
            value={active}
          >
            {CELL_EMOJIS.map((e) => (
              <ToggleGroupItem
                key={e.value}
                value={e.value}
                title={e.label}
                aria-label={e.label}
                className={`${emojiClass} aria-pressed:ring-primary`}
                onPressedChange={() => onToggle(e.value)}
              >
                {e.value}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {topPicks && onToggleTopPick && active.length > 0 && (
            <>
              <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mt-2.5 mb-2">
                Kolumnens toppval
              </p>
              <ToggleGroup
                aria-label="Kolumnens toppval"
                multiple
                spacing={1.5}
                className="flex-wrap"
                value={topPicks}
              >
                {active.map((emoji) => (
                  <ToggleGroupItem
                    key={emoji}
                    value={emoji}
                    className={`${emojiClass} aria-pressed:ring-amber-400`}
                    onPressedChange={() => onToggleTopPick(emoji)}
                    title={
                      topPicks.includes(emoji)
                        ? "Ta bort toppval"
                        : "Markera som kolumnens toppval"
                    }
                  >
                    <span data-top-pick={topPicks.includes(emoji) || undefined}>
                      {emoji}
                    </span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          )}
        </div>
      );
    }

    if (item.handicapPicker) {
      const { active, onSet, onClear } = item.handicapPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Handicap
          </p>
          {/* New handicaps always go below the cell; older saves may still
              hold "above" ones, which keep rendering where they were. */}
          <ToggleGroup
            aria-label="Handicap"
            spacing={1.5}
            value={active ? [String(active.meters)] : []}
            onValueChange={([next]) =>
              next === undefined ? onClear() : onSet(Number(next), "below")
            }
          >
            {HANDICAP_PRESETS.map((meters) => (
              <ToggleGroupItem
                key={meters}
                value={String(meters)}
                className="h-8 min-w-0 px-1.5 rounded-md font-display text-sm font-bold tabular-nums bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-(--tf-accent) aria-pressed:text-white aria-pressed:hover:bg-(--tf-accent) aria-pressed:hover:text-white"
              >
                {meters}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      );
    }

    if (item.trendPicker) {
      const { active, onSelect } = item.trendPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Trend
          </p>
          <ToggleGroup
            aria-label="Trend"
            spacing={1.5}
            value={active ? [active] : []}
            onValueChange={([next]) => onSelect((next as Trend) ?? null)}
          >
            {TRENDS.map(({ value, label }) => {
              const Icon = value === "up" ? TrendingUp : TrendingDown;
              return (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className={[
                    "h-8 px-2 gap-1.5 rounded-md font-display text-sm font-bold bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:text-white aria-pressed:hover:text-white",
                    value === "up"
                      ? "aria-pressed:bg-emerald-600 aria-pressed:hover:bg-emerald-600"
                      : "aria-pressed:bg-red-600 aria-pressed:hover:bg-red-600",
                  ].join(" ")}
                >
                  <Icon className="size-4" strokeWidth={2.5} />
                  {label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      );
    }

    if (item.staffPicker) {
      const picker = item.staffPicker;
      const value = [
        ...(picker.driver ? ["driver"] : []),
        ...(picker.trainer ? ["trainer"] : []),
      ];
      // Two independent on/off buttons in one group, so arrow keys move
      // between them.
      const onValueChange = (next: string[]) => {
        if (next.includes("driver") !== picker.driver)
          picker.onDriver(!picker.driver);
        if (next.includes("trainer") !== picker.trainer)
          picker.onTrainer(!picker.trainer);
      };
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Kusk & tränare
          </p>
          <ToggleGroup
            aria-label="Kusk och tränare"
            multiple
            spacing={1.5}
            className="grid w-full grid-cols-2"
            value={value}
            onValueChange={onValueChange}
          >
            {STAFF_OPTIONS.map((o) => (
              <ToggleGroupItem
                key={o.key}
                value={o.key}
                title={`${o.label} (${o.points} p)`}
                className={[
                  "h-8 min-w-0 justify-start gap-1.5 rounded-md px-2 font-display text-xs font-bold whitespace-nowrap bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  o.key === "trainer"
                    ? "[&>svg]:text-sky-500 aria-pressed:bg-sky-600 aria-pressed:text-white aria-pressed:hover:bg-sky-600 aria-pressed:hover:text-white aria-pressed:[&>svg]:text-white"
                    : "[&>svg]:text-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-amber-950 aria-pressed:hover:bg-amber-400 aria-pressed:hover:text-amber-950 aria-pressed:[&>svg]:text-amber-950",
                ].join(" ")}
              >
                <Star className="size-3.5 shrink-0 fill-current" strokeWidth={0} />
                {o.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      );
    }

    if (item.toggle) {
      const { label, checked, onToggle } = item.toggle;
      if (!isMobile) {
        return (
          <DropdownMenuCheckboxItem
            key={i}
            checked={checked}
            onCheckedChange={onToggle}
            disabled={isLocked}
            className="mx-1 h-8 pl-2"
          >
            {label}
          </DropdownMenuCheckboxItem>
        );
      }
      return (
        <label
          key={i}
          className="w-full h-10 flex items-center justify-between gap-3 px-3 cursor-pointer hover:bg-accent"
        >
          <span>{label}</span>
          <Switch
            checked={checked}
            onCheckedChange={onToggle}
            className="data-checked:bg-(--tf-accent)"
          />
        </label>
      );
    }

    if (item.divider) {
      return isMobile ? (
        <Separator key={i} className="my-1.5 mx-2 data-horizontal:w-auto" />
      ) : (
        <DropdownMenuSeparator key={i} className="my-1.5 mx-2" />
      );
    }

    if (!isMobile) {
      return (
        <DropdownMenuItem
          key={i}
          variant={item.danger ? "destructive" : "default"}
          disabled={item.disabled || isLocked}
          // Deleting this cell's row closes the menu on its own (the parent
          // clears ctxMenu); everything else keeps it open.
          closeOnClick={false}
          className="mx-1 h-8 px-2"
          onClick={item.onClick}
        >
          {item.label}
        </DropdownMenuItem>
      );
    }

    return (
      <Button
        key={i}
        variant="ghost"
        disabled={item.disabled}
        className={[
          "w-full h-10 sm:h-8 justify-start rounded-none px-4 font-normal",
          item.danger
            ? "text-destructive hover:bg-destructive/10 hover:text-destructive"
            : "",
        ].join(" ")}
        onClick={() => {
          // Deleting this cell's row closes the menu on its own (the parent
          // clears ctxMenu); everything else keeps it open.
          if (!item.disabled) item.onClick?.();
        }}
      >
        {item.label}
      </Button>
    );
  };

  // Locked items are also wrapped in an inert, dimmed container so the
  // picker sections' plain buttons (and the mobile sheet's controls) can't
  // be clicked or focused either.
  const content = items.map((item, i) => {
    const isLocked = locked && !item.toggle?.locksMenu && !item.divider;
    const el = renderItem(item, i, isLocked);
    return isLocked ? (
      <div key={i} inert className="opacity-50">
        {el}
      </div>
    ) : (
      el
    );
  });

  if (isMobile) {
    // The Drawer brings the backdrop, swipe-down and Escape to close, focus
    // handling and scroll locking. It's capped below the full viewport
    // height so the header (with its close button) and a strip of backdrop
    // always stay on screen; the options scroll inside it instead.
    return (
      <Drawer
        open
        showSwipeHandle
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DrawerContent
          data-ctx-menu
          className="rounded-t-2xl border-t-[3px] border-t-(--tf-accent) shadow-2xl"
          style={accentVars}
        >
          <DrawerHeader className="flex-row items-center justify-between border-b border-border px-4 py-2.5">
            <DrawerTitle className="font-display text-base font-bold tracking-tight">
              {title}
            </DrawerTitle>
            <DrawerClose
              className="-mr-1.5 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Stäng"
            >
              <X className="size-4" />
            </DrawerClose>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto overscroll-contain pb-[max(env(safe-area-inset-bottom),0.375rem)]">
            {content}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    // Non-modal so a click on another cell both closes this menu and opens
    // that cell's, instead of being swallowed by a modal backdrop.
    <DropdownMenu
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DropdownMenuContent
        data-ctx-menu
        anchor={anchor}
        side="right"
        align="start"
        collisionPadding={8}
        className="w-auto min-w-50 overscroll-contain rounded-xl border border-border border-t-[3px] border-t-(--tf-accent) px-0 py-1.5 shadow-2xl"
        style={accentVars}
      >
        {title !== "Cellalternativ" && (
          <p className="px-3 pt-1 pb-1 font-display text-sm font-bold tracking-tight">
            {title}
          </p>
        )}
        {content}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

