import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { prepareCountHaptics } from "@/lib/haptics";

/**
 * A counter is on screen: the iPhone reads its silent switch now, so the
 * first count already knows whether to vibrate.
 */
export function useCountHapticsReady(active = true): void {
  const enableHaptics = useNoorStore((s) => s.prefs.enableHaptics);
  const hapticStrength = useNoorStore((s) => s.prefs.hapticStrength);
  React.useEffect(() => {
    if (active) prepareCountHaptics({ enableHaptics, hapticStrength });
  }, [active, enableHaptics, hapticStrength]);
}
