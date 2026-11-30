import { cn } from "@/lib/utils";
import { DISTANCES, distanceStep } from "../config/distances";

// Four rising bars, filled up to the distance's step — S lights one, ST all
// four. Reads like a signal meter: "how long is this race" without needing
// to remember what the letters stand for. Uses currentColor, so it adapts to
// whatever badge or menu row it sits in.
export function DistanceMeter({
  distance,
  className,
  style,
}: {
  distance: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const step = distanceStep(distance);
  return (
    <span
      aria-hidden
      style={style}
      className={cn("inline-flex items-end gap-[1.5px] h-2", className)}
    >
      {DISTANCES.map((_, i) => (
        <span
          key={i}
          className={cn(
            "w-[3px] rounded-[1px] bg-current transition-opacity duration-200",
            i < step ? "opacity-100" : "opacity-30",
          )}
          style={{ height: `${((i + 1) / DISTANCES.length) * 100}%` }}
        />
      ))}
    </span>
  );
}
