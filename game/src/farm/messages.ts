// Playful drone speech for common mistakes. Shown in a speech bubble on the farm.
const RULES: [RegExp, string][] = [
  [/not ripe/, "Not ripe. Staring won't help."],
  [/nothing to harvest/, "Harvesting air is a bold strategy."],
  [/needs Soil/, "Soil first. Seeds are picky."],
  [/already has a crop/, "That tile is taken. Farms are not a sharing economy."],
  [/cannot till a tile/, "Never plow over a crop. Be gentle."],
  [/divide by zero/, "Dividing by zero. The universe has notes."],
  [/ran for too long/, "Going in circles. Literally."],
  [/hedge is in the way/, "Ouch. That hedge has opinions. Ask can_move() first."],
  [/shift is over/, "The shift bell rang. The drone has clocked out."],
];

/** A friendly line for a known mistake, or undefined to show the raw message. */
export function funnyFor(message: string): string | undefined {
  return RULES.find(([re]) => re.test(message))?.[1];
}

export type HatId = "top" | "chef" | "straw";

export const HATS: Record<HatId, { name: string; how: string }> = {
  top: { name: "Top Hat", how: "Harvest your first crop" },
  chef: { name: "Chef Hat", how: "Harvest your first carrot" },
  straw: { name: "Straw Hat", how: "Finish six lessons" },
};
