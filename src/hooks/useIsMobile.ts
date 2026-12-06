import { useEffect, useState } from "react";

// A floating popup anchored to a specific cell doesn't translate well to
// touch — the cell context menu instead becomes a bottom sheet below this
// breakpoint. Mirrors the dark-mode media-query pattern in App.tsx.
export function useIsMobile() {
  const query = "(max-width: 639px)";
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return isMobile;
}
