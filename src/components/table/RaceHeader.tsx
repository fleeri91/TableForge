import { CarFront, ChevronDown, RotateCcw } from "lucide-react";
import { DistanceMeter } from "../DistanceMeter";
import {
  DISTANCES,
  DISTANCE_INFO,
  type Distance,
} from "../../config/distances";
import { START_METHOD_INFO, type StartMethod } from "../../config/startMethods";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// The start methods in menu order, with their icons (start car / volte).
const START_OPTIONS: { value: StartMethod; Icon: typeof CarFront }[] = [
  { value: "A", Icon: CarFront },
  { value: "V", Icon: RotateCcw },
];

// A race's column header. It names the race and, on a second line, its
// conditions ("▂▄▆█ Medel · Auto"), so they're readable at a glance. The
// whole header is a button that opens one menu with both settings; it stays
// open after a pick, so distance and start method can be set in one go.
// When the race has handicaps, Auto is disabled with a note saying why.
export function RaceHeader({
  name,
  distance,
  startMethod,
  autoLocked,
  accentVars,
  onDistance,
  onStartMethod,
}: {
  name: string;
  distance: Distance;
  startMethod: StartMethod;
  autoLocked: boolean;
  accentVars: React.CSSProperties;
  onDistance: (d: Distance) => void;
  onStartMethod: (m: StartMethod) => void;
}) {
  const StartIcon = startMethod === "A" ? CarFront : RotateCcw;
  const distanceName = DISTANCE_INFO[distance].name;
  const startName = START_METHOD_INFO[startMethod].full;
  const autoDisabled = autoLocked && startMethod !== "A";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${name}: ${distanceName}, ${startName.toLowerCase()}. Ändra distans och startmetod`}
        title={`${distanceName} · ${startName} — klicka för att ändra`}
        className="group/race flex size-full flex-col justify-center gap-1.5 px-2 text-left cursor-pointer select-none outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--tf-accent)_12%,var(--tf-soft))] data-popup-open:bg-[color-mix(in_oklab,var(--tf-accent)_12%,var(--tf-soft))] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--tf-accent)"
      >
        <span className="flex w-full items-center gap-1">
          <span className="min-w-0 truncate font-display text-base font-bold leading-none tracking-tight text-(--tf-ink)">
            {name}
          </span>
          <ChevronDown className="ml-auto size-4 shrink-0 text-(--tf-ink) opacity-50 transition-opacity group-hover/race:opacity-100 group-data-popup-open/race:opacity-100 print:hidden" />
        </span>
        <span className="flex w-full min-w-0 items-center gap-1.5 text-xs font-medium leading-none text-(--tf-ink)/75">
          <DistanceMeter
            distance={distance}
            className="h-3 shrink-0 text-(--tf-accent)"
          />
          <span className="truncate">{distanceName}</span>
          <span aria-hidden className="opacity-50">
            ·
          </span>
          <StartIcon className="size-3.5 shrink-0" strokeWidth={2.5} />
          <span className="truncate">{START_METHOD_INFO[startMethod].name}</span>
        </span>
      </DropdownMenuTrigger>
      {/* The popup renders in a portal, outside the table's color scope,
          so it gets the game-color variables passed in. */}
      <DropdownMenuContent
        align="start"
        className="w-auto min-w-48"
        style={accentVars}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Distans</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={distance}
            onValueChange={(v) => onDistance(v as Distance)}
          >
            {DISTANCES.map((d) => (
              <DropdownMenuRadioItem key={d} value={d}>
                <span className="flex w-full items-center gap-2.5">
                  <DistanceMeter
                    distance={d}
                    className="h-3 text-(--tf-accent)"
                  />
                  <span className="w-5 font-display font-bold">{d}</span>
                  <span className="font-medium">{DISTANCE_INFO[d].name}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Startmetod</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={startMethod}
            onValueChange={(v) => onStartMethod(v as StartMethod)}
          >
            {START_OPTIONS.map(({ value, Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                disabled={value === "A" && autoDisabled}
              >
                <span className="flex w-full items-center gap-2.5">
                  <Icon
                    className="size-3.5 text-(--tf-accent)"
                    strokeWidth={2.5}
                  />
                  <span className="font-medium">
                    {START_METHOD_INFO[value].full}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {autoDisabled && (
            <p className="max-w-48 px-1.5 py-1 text-xs text-muted-foreground">
              Ta bort tilläggen för att välja autostart.
            </p>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
