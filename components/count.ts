/** count(1, "file") is "1 file", and count(2, "file") is "2 files". */
export function count(amount: number, noun: string): string {
  return `${amount.toLocaleString("en")} ${noun}${amount === 1 ? "" : "s"}`;
}
