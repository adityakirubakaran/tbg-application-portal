export const TAG_COLORS = ["navy", "blue", "green", "amber", "red", "violet", "gray"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const TAG_CLASSES: Record<TagColor, string> = {
  navy: "bg-navy-50 text-navy-800 ring-navy-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
  green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  amber: "bg-amber-50 text-amber-900 ring-amber-200",
  red: "bg-red-50 text-red-800 ring-red-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
  gray: "bg-zinc-100 text-zinc-700 ring-zinc-200",
};
export const TAG_DOT: Record<TagColor, string> = {
  navy: "bg-navy-600",
  blue: "bg-sky-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  violet: "bg-violet-500",
  gray: "bg-zinc-400",
};
export function tagColor(c: string): TagColor {
  return (TAG_COLORS as readonly string[]).includes(c) ? (c as TagColor) : "navy";
}
export type TagOption = { id: string; name: string; color: string };
