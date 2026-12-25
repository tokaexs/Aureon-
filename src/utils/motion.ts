import type { Transition, Variants } from 'framer-motion';

export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const controlSpring = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.72,
} satisfies Transition;

export const pageTransition = {
  duration: 0.2,
  ease: MOTION_EASE_OUT,
} satisfies Transition;

export const overlayTransition = {
  duration: 0.18,
  ease: MOTION_EASE_OUT,
} satisfies Transition;

export const drawerTransition = {
  duration: 0.24,
  ease: MOTION_EASE_OUT,
} satisfies Transition;

export const sidebarSpring = {
  type: 'spring',
  stiffness: 360,
  damping: 34,
  mass: 0.9,
} satisfies Transition;

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -5 },
};

export const drawerVariants: Variants = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 24 },
};

export const modalVariants: Variants = {
  initial: { opacity: 0, y: -10, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.99 },
};
