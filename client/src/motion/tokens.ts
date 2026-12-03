/**
 * Shared motion tokens for CapriGuard. Use these instead of ad-hoc durations.
 * CSS transitions for hover/focus; framer-motion for layout/mount transitions;
 * existing Three.js methods for 3D.
 */

export const motionTokens = {
  instant: 100,
  fast: 160,
  normal: 260,
  slow: 420,

  easing: {
    standard: [0.22, 1, 0.36, 1] as const,
    exit: [0.4, 0, 1, 1] as const,
    emphasized: [0.16, 1, 0.3, 1] as const,
  },

  spring: {
    navigation: { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.75 },
    gentle: { type: "spring" as const, stiffness: 240, damping: 28 },
    snappy: { type: "spring" as const, stiffness: 500, damping: 32 },
  },
};

/** Navigation order for direction-aware page transitions. */
export const navigationOrder: Record<"farm" | "insights" | "control", number> = {
  farm: 0,
  insights: 1,
  control: 2,
};

export function directionFor(from: string, to: string): 1 | -1 {
  const a = navigationOrder[from as keyof typeof navigationOrder] ?? 0;
  const b = navigationOrder[to as keyof typeof navigationOrder] ?? 0;
  return b >= a ? 1 : -1;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Page transition variants honouring direction + reduced motion. */
export function pageVariants(direction: 1 | -1, reduced: boolean) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: motionTokens.fast / 1000 } },
      exit: { opacity: 0, transition: { duration: motionTokens.instant / 1000 } },
    };
  }
  return {
    initial: { opacity: 0, x: 28 * direction, scale: 0.992, filter: "blur(3px)" },
    animate: {
      opacity: 1, x: 0, scale: 1, filter: "blur(0px)",
      transition: { duration: motionTokens.normal / 1000, ease: motionTokens.easing.standard },
    },
    exit: {
      opacity: 0, x: -20 * direction, scale: 0.992,
      transition: { duration: motionTokens.fast / 1000, ease: motionTokens.easing.exit },
    },
  };
}
