export const RANDOM_ACC_SLUGS = [
  "bf-acc-random-mini-9k",
  "bf-acc-random-pro-29k",
  "bf-acc-random-ultra-49k",
] as const;

export type RandomAccSlug = (typeof RANDOM_ACC_SLUGS)[number];
