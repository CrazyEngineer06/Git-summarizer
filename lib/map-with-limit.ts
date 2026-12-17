/**
 * Like Promise.all(items.map(work)), but with only a few running at a time.
 * The results keep the order of the items.
 */
export async function mapWithLimit<Item, Result>(
  items: Item[],
  limit: number,
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  let next = 0;
  // Each worker takes the next waiting item as soon as it has finished one.
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}
