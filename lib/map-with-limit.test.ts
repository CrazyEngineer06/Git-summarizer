import { expect, it } from "vitest";
import { mapWithLimit } from "./map-with-limit";

it("keeps the order and never runs too many at once", async () => {
  let running = 0;
  let most = 0;
  const results = await mapWithLimit([5, 1, 4, 2, 3], 2, async (n) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running--;
    return n * 10;
  });
  expect(results).toEqual([50, 10, 40, 20, 30]);
  expect(most).toBe(2);
});

it("fails if one of them fails", async () => {
  await expect(
    mapWithLimit([1, 2], 2, async (n) => {
      if (n === 2) throw new Error("no");
    }),
  ).rejects.toThrow("no");
});
