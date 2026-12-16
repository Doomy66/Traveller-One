/** From 0 to 1 easing in and out, `x` already between them. */
export const ease = (x: number): number => x * x * (3 - 2 * x);

/** 0 up to `a`, 1 from `b`, easing between. */
export const easeBetween = (a: number, b: number, x: number): number => ease(Math.max(0, Math.min(1, (x - a) / (b - a))));
