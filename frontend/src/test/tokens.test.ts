import { expect, it } from "vitest";

/**
 * Tailwind 4 compiles `bg-[--color-x]` to an empty rule and says nothing. The
 * whole interface once lost its colours that way, with every test passing.
 */
it("never refers to a design token in the form Tailwind 4 silently drops", () => {
  const sources = import.meta.glob("../**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<
    string,
    string
  >;

  const offenders = Object.entries(sources)
    .filter(([, source]) => /-\[--/.test(source))
    .map(([path]) => path);

  expect(Object.keys(sources).length).toBeGreaterThan(10);
  expect(offenders).toEqual([]);
});
