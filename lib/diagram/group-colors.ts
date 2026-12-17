type Colors = { area: string; box: string; border: string; text: string };

/** One set per group. A diagram with more groups starts again at the top. */
const LIGHT: Colors[] = [
  { area: "#f1f6fd", box: "#d9e8fb", border: "#2f6fb7", text: "#12304f" },
  { area: "#fdf6ea", box: "#fbe6c0", border: "#b3731a", text: "#4d2f06" },
  { area: "#eff9f2", box: "#d2efdb", border: "#2e8550", text: "#123d22" },
  { area: "#f6f2fd", box: "#e4daf8", border: "#7551b8", text: "#33205a" },
  { area: "#fdf1f3", box: "#fad7dd", border: "#b8435a", text: "#521622" },
  { area: "#edf8f8", box: "#cdecec", border: "#23797b", text: "#0e3a3b" },
];
const DARK: Colors[] = [
  { area: "#182330", box: "#1f3c5c", border: "#6aa5e3", text: "#e3eefa" },
  { area: "#2a2218", box: "#553b14", border: "#dba550", text: "#fbeeda" },
  { area: "#182820", box: "#1c4a2f", border: "#63b884", text: "#def3e6" },
  { area: "#231d30", box: "#41305f", border: "#a98be0", text: "#ede5fa" },
  { area: "#2d1b20", box: "#5c2633", border: "#e0798d", text: "#fbe3e7" },
  { area: "#17292a", box: "#174a4c", border: "#57b3b6", text: "#daf1f1" },
];

export function groupColors(index: number, isDark: boolean): Colors {
  const colors = isDark ? DARK : LIGHT;
  return colors[index % colors.length];
}
