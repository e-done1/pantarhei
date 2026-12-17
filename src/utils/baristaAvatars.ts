/**
 * PantaRhei Barista Avatars, Circular Cropper & ID Badge PNG Generator
 *
 * Provides 20 illustrated chibi barista badges across two packs
 * (12 Coffee Dojo Fighters + 8 Coffee Zen Masters) with offline SVG fallback,
 * circular pan/zoom avatar cropping, and printable `<name>_id.png` QR identity cards.
 */

import QRCode from "qrcode";
import type { BaristaAvatarPack, BaristaCartoonPresetId } from "../types/barista.ts";

export type DojoCoffeeTool =
  | "portafilter"
  | "french_press"
  | "moka_pot"
  | "v60"
  | "coffee_bags"
  | "milk_jug"
  | "latte_garden"
  | "grind_meditation"
  | "v60_waterfall"
  | "espresso_stream";

export interface BaristaCartoonPreset {
  id: BaristaCartoonPresetId;
  pack: BaristaAvatarPack;
  imagePath: string;
  label: string;
  tool: DojoCoffeeTool;
  toolLabel: string;
  gender: "male" | "female";
  bgStart: string;
  bgEnd: string;
  ring: string;
  aura: string;
  skin: string;
  hair: string;
  hairStyle: "spiky" | "ponytail" | "mohawk" | "twintails" | "monk" | "bob" | "swept" | "braid" | "fade" | "bun" | "quiff" | "waves";
  gi: string;
  sash: string;
  headband: string;
}

export const BARISTA_CARTOON_PRESETS: BaristaCartoonPreset[] = [
  {
    id: 1,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_01_portafilter_m.webp",
    label: "Portafilter Sensei",
    tool: "portafilter",
    toolLabel: "Portafilter",
    gender: "male",
    bgStart: "#78350f",
    bgEnd: "#1e1b4b",
    ring: "#f59e0b",
    aura: "#fbbf24",
    skin: "#f1c27d",
    hair: "#1c1917",
    hairStyle: "spiky",
    gi: "#b45309",
    sash: "#fde047",
    headband: "#ef4444",
  },
  {
    id: 2,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_02_portafilter_f.webp",
    label: "Portafilter Kunoichi",
    tool: "portafilter",
    toolLabel: "Portafilter",
    gender: "female",
    bgStart: "#9a3412",
    bgEnd: "#3b0764",
    ring: "#fb923c",
    aura: "#fed7aa",
    skin: "#ffdbac",
    hair: "#312e81",
    hairStyle: "ponytail",
    gi: "#dc2626",
    sash: "#facc15",
    headband: "#f59e0b",
  },
  {
    id: 3,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_03_french_press_m.webp",
    label: "Press Bruiser",
    tool: "french_press",
    toolLabel: "French Press",
    gender: "male",
    bgStart: "#0c4a6e",
    bgEnd: "#172554",
    ring: "#38bdf8",
    aura: "#7dd3fc",
    skin: "#c68642",
    hair: "#0f172a",
    hairStyle: "mohawk",
    gi: "#0369a1",
    sash: "#f59e0b",
    headband: "#38bdf8",
  },
  {
    id: 4,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_04_french_press_f.webp",
    label: "Press Valkyrie",
    tool: "french_press",
    toolLabel: "French Press",
    gender: "female",
    bgStart: "#155e75",
    bgEnd: "#1e1b4b",
    ring: "#22d3ee",
    aura: "#a5f3fc",
    skin: "#f1c27d",
    hair: "#7c2d12",
    hairStyle: "twintails",
    gi: "#0891b2",
    sash: "#fde047",
    headband: "#f43f5e",
  },
  {
    id: 5,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_05_moka_pot_m.webp",
    label: "Moka Monk",
    tool: "moka_pot",
    toolLabel: "Moka Pot",
    gender: "male",
    bgStart: "#7f1d1d",
    bgEnd: "#292524",
    ring: "#fb7185",
    aura: "#fca5a5",
    skin: "#e0ac69",
    hair: "#292524",
    hairStyle: "monk",
    gi: "#991b1b",
    sash: "#fbbf24",
    headband: "#f8fafc",
  },
  {
    id: 6,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_06_moka_pot_f.webp",
    label: "Moka Ronin",
    tool: "moka_pot",
    toolLabel: "Moka Pot",
    gender: "female",
    bgStart: "#881337",
    bgEnd: "#1e1b4b",
    ring: "#f472b6",
    aura: "#fbcfe8",
    skin: "#ffdbac",
    hair: "#0f172a",
    hairStyle: "bob",
    gi: "#be123c",
    sash: "#38bdf8",
    headband: "#fbbf24",
  },
  {
    id: 7,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_07_v60_m.webp",
    label: "V60 Tactician",
    tool: "v60",
    toolLabel: "V60 Dripper",
    gender: "male",
    bgStart: "#065f46",
    bgEnd: "#0f172a",
    ring: "#34d399",
    aura: "#6ee7b7",
    skin: "#f1c27d",
    hair: "#451a03",
    hairStyle: "swept",
    gi: "#047857",
    sash: "#38bdf8",
    headband: "#10b981",
  },
  {
    id: 8,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_08_v60_f.webp",
    label: "V60 Archer",
    tool: "v60",
    toolLabel: "V60 Dripper",
    gender: "female",
    bgStart: "#115e59",
    bgEnd: "#1e293b",
    ring: "#2dd4bf",
    aura: "#99f6e4",
    skin: "#c68642",
    hair: "#171717",
    hairStyle: "braid",
    gi: "#0d9488",
    sash: "#f472b6",
    headband: "#fde047",
  },
  {
    id: 9,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_09_coffee_bags_m.webp",
    label: "Roast Brawler",
    tool: "coffee_bags",
    toolLabel: "Coffee Bags",
    gender: "male",
    bgStart: "#581c87",
    bgEnd: "#172554",
    ring: "#c084fc",
    aura: "#e9d5ff",
    skin: "#8d5524",
    hair: "#0a0a0a",
    hairStyle: "fade",
    gi: "#7e22ce",
    sash: "#22c55e",
    headband: "#f59e0b",
  },
  {
    id: 10,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_10_coffee_bags_f.webp",
    label: "Bean Striker",
    tool: "coffee_bags",
    toolLabel: "Coffee Bags",
    gender: "female",
    bgStart: "#701a75",
    bgEnd: "#1e1b4b",
    ring: "#e879f9",
    aura: "#f5d0fe",
    skin: "#e0ac69",
    hair: "#7c2d12",
    hairStyle: "bun",
    gi: "#a21caf",
    sash: "#fde047",
    headband: "#22d3ee",
  },
  {
    id: 11,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_11_milk_jug_m.webp",
    label: "Latte Duelist",
    tool: "milk_jug",
    toolLabel: "Milk Jug",
    gender: "male",
    bgStart: "#1d4ed8",
    bgEnd: "#0f172a",
    ring: "#60a5fa",
    aura: "#bfdbfe",
    skin: "#ffdbac",
    hair: "#78350f",
    hairStyle: "quiff",
    gi: "#2563eb",
    sash: "#f8fafc",
    headband: "#fb7185",
  },
  {
    id: 12,
    pack: "dojo",
    imagePath: "./assets/avatars/dojo_12_milk_jug_f.webp",
    label: "Microfoam Ninja",
    tool: "milk_jug",
    toolLabel: "Milk Jug",
    gender: "female",
    bgStart: "#312e81",
    bgEnd: "#4c0519",
    ring: "#facc15",
    aura: "#fef08a",
    skin: "#8d5524",
    hair: "#4c1d95",
    hairStyle: "waves",
    gi: "#4f46e5",
    sash: "#fbbf24",
    headband: "#38bdf8",
  },
  {
    id: 13,
    pack: "zen",
    imagePath: "./assets/avatars/zen_13_latte_garden_m.webp",
    label: "Latte Zen Monk",
    tool: "latte_garden",
    toolLabel: "Latte Garden",
    gender: "male",
    bgStart: "#2c5e57",
    bgEnd: "#1e3a3a",
    ring: "#5eead4",
    aura: "#fef3c7",
    skin: "#f1c27d",
    hair: "#451a03",
    hairStyle: "swept",
    gi: "#78350f",
    sash: "#fde047",
    headband: "#5eead4",
  },
  {
    id: 14,
    pack: "zen",
    imagePath: "./assets/avatars/zen_14_latte_garden_f.webp",
    label: "Latte Zen Master",
    tool: "latte_garden",
    toolLabel: "Latte Garden",
    gender: "female",
    bgStart: "#134e4a",
    bgEnd: "#1f2937",
    ring: "#2dd4bf",
    aura: "#fde68a",
    skin: "#6f4423",
    hair: "#1c1917",
    hairStyle: "bun",
    gi: "#78350f",
    sash: "#fcd34d",
    headband: "#2dd4bf",
  },
  {
    id: 15,
    pack: "zen",
    imagePath: "./assets/avatars/zen_15_grind_meditation_m.webp",
    label: "Grind Sage",
    tool: "grind_meditation",
    toolLabel: "Grind Focus",
    gender: "male",
    bgStart: "#365314",
    bgEnd: "#1e293b",
    ring: "#a3e635",
    aura: "#fde047",
    skin: "#e0ac69",
    hair: "#292524",
    hairStyle: "swept",
    gi: "#713f12",
    sash: "#fbbf24",
    headband: "#a3e635",
  },
  {
    id: 16,
    pack: "zen",
    imagePath: "./assets/avatars/zen_16_grind_meditation_f.webp",
    label: "Grind Mystic",
    tool: "grind_meditation",
    toolLabel: "Grind Focus",
    gender: "female",
    bgStart: "#14532d",
    bgEnd: "#0f172a",
    ring: "#34d399",
    aura: "#fef08a",
    skin: "#9c6239",
    hair: "#1c1917",
    hairStyle: "bob",
    gi: "#713f12",
    sash: "#fbbf24",
    headband: "#34d399",
  },
  {
    id: 17,
    pack: "zen",
    imagePath: "./assets/avatars/zen_17_v60_waterfall_m.webp",
    label: "Waterfall Brewer",
    tool: "v60_waterfall",
    toolLabel: "V60 Waterfall",
    gender: "male",
    bgStart: "#0f766e",
    bgEnd: "#0f172a",
    ring: "#38bdf8",
    aura: "#bae6fd",
    skin: "#f1c27d",
    hair: "#3f200e",
    hairStyle: "quiff",
    gi: "#78350f",
    sash: "#38bdf8",
    headband: "#7dd3fc",
  },
  {
    id: 18,
    pack: "zen",
    imagePath: "./assets/avatars/zen_18_v60_waterfall_f.webp",
    label: "Waterfall Oracle",
    tool: "v60_waterfall",
    toolLabel: "V60 Waterfall",
    gender: "female",
    bgStart: "#115e59",
    bgEnd: "#172554",
    ring: "#67e8f9",
    aura: "#cffafe",
    skin: "#f3cfb3",
    hair: "#29180e",
    hairStyle: "bun",
    gi: "#78350f",
    sash: "#67e8f9",
    headband: "#a5f3fc",
  },
  {
    id: 19,
    pack: "zen",
    imagePath: "./assets/avatars/zen_19_espresso_stream_m.webp",
    label: "Espresso Telekinetic",
    tool: "espresso_stream",
    toolLabel: "Espresso Flow",
    gender: "male",
    bgStart: "#78350f",
    bgEnd: "#1e293b",
    ring: "#fbbf24",
    aura: "#fde68a",
    skin: "#f1c27d",
    hair: "#451a03",
    hairStyle: "spiky",
    gi: "#78350f",
    sash: "#fbbf24",
    headband: "#f59e0b",
  },
  {
    id: 20,
    pack: "zen",
    imagePath: "./assets/avatars/zen_20_espresso_stream_f.webp",
    label: "Espresso Sovereign",
    tool: "espresso_stream",
    toolLabel: "Espresso Flow",
    gender: "female",
    bgStart: "#854d0e",
    bgEnd: "#115e59",
    ring: "#f59e0b",
    aura: "#fef08a",
    skin: "#d19b66",
    hair: "#29180e",
    hairStyle: "waves",
    gi: "#78350f",
    sash: "#facc15",
    headband: "#fbbf24",
  },
];

export function getBaristaPresetById(presetId: number): BaristaCartoonPreset {
  return (
    BARISTA_CARTOON_PRESETS.find((p) => p.id === presetId) || BARISTA_CARTOON_PRESETS[0]
  );
}

export function getBaristaAvatarAssetUrl(presetId: number): string {
  return getBaristaPresetById(presetId).imagePath;
}

export function getBaristaCartoonPreset(presetId: number): BaristaCartoonPreset {
  return getBaristaPresetById(presetId);
}

function buildDojoWeaponSvg(p: BaristaCartoonPreset): string {
  switch (p.tool) {
    case "portafilter":
      return [
        // Golden crema energy swoosh
        `<path d="M54 44 Q82 36 90 60" fill="none" stroke="${p.aura}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`,
        // Portafilter walnut handle + chrome collar
        `<g transform="rotate(-32 76 68)">`,
        `<rect x="74" y="64" width="24" height="7" rx="3.5" fill="#7c2d12" stroke="#451a03" stroke-width="1.2"/>`,
        `<rect x="70" y="65" width="6" height="5" rx="1" fill="#e2e8f0"/>`,
        // Chrome portafilter basket head & twin spouts
        `<ellipse cx="64" cy="67.5" rx="9" ry="7.5" fill="#cbd5e1" stroke="#334155" stroke-width="1.4"/>`,
        `<ellipse cx="64" cy="65.5" rx="7" ry="4.5" fill="#78350f"/>`,
        `<path d="M61 74 L59 80 M67 74 L69 80" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/>`,
        `</g>`,
        `<circle cx="86" cy="44" r="2.2" fill="#fde047"/>`,
      ].join("");

    case "french_press":
      return [
        // Glass cylinder carafe filled with dark coffee
        `<rect x="64" y="45" width="21" height="33" rx="3" fill="#bae6fd" fill-opacity="0.32" stroke="#e2e8f0" stroke-width="1.6"/>`,
        `<rect x="65.5" y="57" width="18" height="19.5" rx="2" fill="#451a03" opacity="0.92"/>`,
        // Plunger lid & rod + gold sphere knob
        `<rect x="63" y="43" width="23" height="4" rx="2" fill="#cbd5e1" stroke="#475569" stroke-width="1"/>`,
        `<line x1="74.5" y1="35" x2="74.5" y2="62" stroke="#f8fafc" stroke-width="2"/>`,
        `<line x1="66.5" y1="62" x2="82.5" y2="62" stroke="#94a3b8" stroke-width="2"/>`,
        `<circle cx="74.5" cy="34" r="3.4" fill="#f59e0b" stroke="#78350f" stroke-width="1"/>`,
        // Steel base & handle
        `<path d="M85 50 Q92 50 92 61 Q92 71 85 71" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>`,
        `<rect x="63" y="76.5" width="23" height="4" rx="1.5" fill="#94a3b8"/>`,
      ].join("");

    case "moka_pot":
      return [
        // Comic steam clouds above Moka spout
        `<circle cx="67" cy="35" r="3" fill="#ffffff" opacity="0.85"/>`,
        `<circle cx="72" cy="31" r="4" fill="#ffffff" opacity="0.7"/>`,
        // Octagonal aluminum top chamber & pointed lid + black knob
        `<polygon points="65,45 83,45 80,61 68,61" fill="#e2e8f0" stroke="#334155" stroke-width="1.2"/>`,
        `<polygon points="64,45 74,38 84,45" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>`,
        `<rect x="72" y="34" width="4" height="4" rx="1" fill="#0f172a"/>`,
        // Flared bottom water boiler
        `<polygon points="68,61 80,61 85,78 63,78" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>`,
        // Side spout & black angular ergonomic handle
        `<polygon points="65,46 60,48 66,51" fill="#94a3b8"/>`,
        `<path d="M82 48 L91 50 L89 67 L81 66" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>`,
      ].join("");

    case "v60":
      return [
        // Water pour bloom swirl from kettle/arc
        `<path d="M58 34 Q72 28 76 42" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>`,
        // Ceramic V60 conical dripper with spiral ribs & curved handle
        `<polygon points="60,43 89,43 78,66 71,66" fill="#f8fafc" stroke="${p.aura}" stroke-width="1.5"/>`,
        `<line x1="65" y1="45" x2="73" y2="62" stroke="#cbd5e1" stroke-width="1.5"/>`,
        `<line x1="74" y1="45" x2="75" y2="62" stroke="#cbd5e1" stroke-width="1.5"/>`,
        `<line x1="83" y1="45" x2="77" y2="62" stroke="#cbd5e1" stroke-width="1.5"/>`,
        `<path d="M88 46 Q95 48 93 56 Q91 61 82 60" fill="none" stroke="#f8fafc" stroke-width="2.8" stroke-linecap="round"/>`,
        // Server base & rich brewed amber stream
        `<rect x="65" y="66" width="19" height="3.5" rx="1.5" fill="${p.ring}"/>`,
        `<circle cx="74.5" cy="76" r="7.5" fill="#92400e" stroke="#e2e8f0" stroke-width="1.4"/>`,
      ].join("");

    case "coffee_bags":
      return [
        // Specialty colorful coffee bag pouch
        `<g transform="rotate(8 76 62)">`,
        `<rect x="64" y="45" width="23" height="33" rx="3" fill="${p.aura}" stroke="#1e293b" stroke-width="1.4"/>`,
        `<polygon points="64,45 87,45 85,51 66,51" fill="${p.ring}"/>`,
        `<rect x="67" y="55" width="17" height="12" rx="2" fill="#ffffff" opacity="0.92"/>`,
        `<ellipse cx="75.5" cy="61" rx="4.2" ry="3" fill="#451a03"/>`,
        `<path d="M72.5 61 Q75.5 59.5 78.5 61" fill="none" stroke="#fde047" stroke-width="1"/>`,
        `</g>`,
        // Flying roasted comic coffee beans
        `<ellipse cx="60" cy="43" rx="4" ry="2.7" transform="rotate(-25 60 43)" fill="#451a03" stroke="#fde047" stroke-width="0.9"/>`,
        `<ellipse cx="90" cy="39" rx="3.8" ry="2.5" transform="rotate(30 90 39)" fill="#78350f" stroke="#fde047" stroke-width="0.9"/>`,
      ].join("");

    case "milk_jug":
      return [
        // Gleaming latte-art microfoam swirl arc
        `<path d="M62 49 Q54 39 67 34 Q76 31 80 39" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>`,
        `<circle cx="57" cy="39" r="2.2" fill="#ffffff"/>`,
        // Chrome milk pitcher with angled spout & arched handle
        `<polygon points="62,48 84,48 87,77 65,77" fill="#e2e8f0" stroke="#334155" stroke-width="1.4"/>`,
        `<polygon points="62,48 56,45 64,54" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>`,
        `<path d="M84 52 Q93 53 93 64 Q93 73 86 73" fill="none" stroke="#94a3b8" stroke-width="3.2" stroke-linecap="round"/>`,
        `<ellipse cx="74" cy="49.5" rx="9" ry="2.2" fill="#ffffff"/>`,
      ].join("");

    case "latte_garden":
      return [
        `<ellipse cx="75" cy="69" rx="14" ry="7" fill="#f8fafc" stroke="#334155" stroke-width="1.4"/>`,
        `<ellipse cx="75" cy="67.5" rx="11" ry="4.5" fill="#d97706" opacity="0.75"/>`,
        `<path d="M67 67.5 Q75 64 83 67.5 M70 67.5 Q75 70 80 67.5" fill="none" stroke="#fef3c7" stroke-width="1.2"/>`,
        `<line x1="78" y1="45" x2="73" y2="66" stroke="#b45309" stroke-width="2.2" stroke-linecap="round"/>`,
      ].join("");

    case "grind_meditation":
      return [
        `<rect x="66" y="47" width="16" height="29" rx="3" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.2"/>`,
        `<polygon points="67,40 81,40 78,47 70,47" fill="#78350f"/>`,
        `<circle cx="62" cy="54" r="1.5" fill="#fde047"/>`,
        `<circle cx="87" cy="51" r="1.5" fill="#fde047"/>`,
        `<circle cx="74" cy="36" r="1.5" fill="#fde047"/>`,
      ].join("");

    case "v60_waterfall":
      return [
        `<polygon points="63,41 85,41 76,55 72,55" fill="#f8fafc" stroke="${p.aura}" stroke-width="1.4"/>`,
        `<line x1="74" y1="55" x2="74" y2="70" stroke="#f59e0b" stroke-width="2.2"/>`,
        `<circle cx="74" cy="74" r="7.5" fill="#92400e" stroke="#e2e8f0" stroke-width="1.4"/>`,
      ].join("");

    case "espresso_stream":
      return [
        `<ellipse cx="75" cy="46" rx="10" ry="5" fill="#cbd5e1" stroke="#334155" stroke-width="1.2"/>`,
        `<path d="M75 51 Q70 59 76 66 T74 74" fill="none" stroke="#d97706" stroke-width="2.6" stroke-linecap="round"/>`,
        `<rect x="66" y="72" width="16" height="10" rx="4" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/>`,
      ].join("");
  }
}

function buildFighterHairSvg(p: BaristaCartoonPreset): string {
  switch (p.hairStyle) {
    case "spiky":
      return `<path d="M23 44 L21 29 L31 32 L36 18 L45 27 L54 16 L60 28 L71 25 L67 42 Q50 32 23 44 Z" fill="${p.hair}"/>`;
    case "ponytail":
      return `<path d="M56 26 Q78 18 76 47 Q70 39 63 36 Z" fill="${p.hair}"/><path d="M23 46 Q25 22 46 21 Q65 22 67 44 Q55 31 44 33 Q33 32 23 46 Z" fill="${p.hair}"/>`;
    case "mohawk":
      return `<path d="M38 29 L41 13 L50 17 L56 14 L54 31 Z" fill="${p.hair}"/><path d="M24 44 Q27 28 45 27 Q63 28 65 44 Q54 34 45 34 Q35 34 24 44 Z" fill="${p.hair}" opacity="0.88"/>`;
    case "twintails":
      return `<path d="M21 36 Q11 45 14 66 Q22 61 25 48 Z" fill="${p.hair}"/><path d="M67 36 Q77 45 74 66 Q66 61 63 48 Z" fill="${p.hair}"/><path d="M23 45 Q26 21 45 21 Q64 21 66 45 Q55 32 45 34 Q34 32 23 45 Z" fill="${p.hair}"/>`;
    case "monk":
      return `<path d="M25 45 Q27 25 45 24 Q63 25 65 45 Q56 36 45 36 Q34 36 25 45 Z" fill="${p.hair}"/>`;
    case "bob":
      return `<path d="M20 62 Q18 22 45 20 Q72 22 70 60 Q64 52 63 42 Q53 31 45 33 Q36 31 27 42 Q26 54 20 62 Z" fill="${p.hair}"/>`;
    case "swept":
      return `<path d="M23 45 Q23 21 48 19 Q69 21 67 43 Q58 31 41 33 Q31 35 23 45 Z" fill="${p.hair}"/><path d="M35 28 L27 39 L40 33 Z" fill="${p.hair}"/>`;
    case "braid":
      return `<path d="M21 48 Q16 62 20 77 Q26 72 26 57 Z" fill="${p.hair}"/><path d="M23 45 Q26 21 45 21 Q64 21 66 45 Q54 32 45 34 Q35 32 23 45 Z" fill="${p.hair}"/>`;
    case "fade":
      return `<path d="M25 43 Q25 22 45 21 Q65 22 65 43 L62 35 Q45 31 28 35 Z" fill="${p.hair}"/>`;
    case "bun":
      return `<circle cx="45" cy="17" r="8" fill="${p.hair}"/><line x1="34" y1="15" x2="57" y2="19" stroke="${p.aura}" stroke-width="2" stroke-linecap="round"/><path d="M23 45 Q25 22 45 21 Q65 22 66 45 Q55 32 45 34 Q34 32 23 45 Z" fill="${p.hair}"/>`;
    case "quiff":
      return `<path d="M23 44 Q22 26 37 22 Q54 14 68 27 Q67 38 64 43 Q52 32 37 33 Q28 35 23 44 Z" fill="${p.hair}"/>`;
    case "waves":
      return `<path d="M19 64 Q15 36 28 23 Q45 18 62 23 Q74 36 70 64 Q63 54 63 42 Q53 32 45 33 Q36 32 26 42 Q26 55 19 64 Z" fill="${p.hair}"/>`;
  }
}

export function buildBaristaCartoonSvg(presetId: number): string {
  const p = getBaristaCartoonPreset(presetId);
  const gradId = `dojo-bg-${p.id}`;
  const isFemale = p.gender === "female";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`,
    `<defs>`,
    `<radialGradient id="${gradId}" cx="50%" cy="42%" r="60%">`,
    `<stop offset="0%" stop-color="${p.bgStart}"/>`,
    `<stop offset="100%" stop-color="${p.bgEnd}"/>`,
    `</radialGradient>`,
    `</defs>`,
    // Saturated radial dojo arena backdrop + burst rays
    `<circle cx="50" cy="50" r="48.5" fill="url(#${gradId})" stroke="${p.ring}" stroke-width="3"/>`,
    `<path d="M50 50 L18 12 L28 8 Z M50 50 L82 12 L72 8 Z M50 50 L93 48 L91 58 Z M50 50 L7 48 L9 58 Z" fill="${p.aura}" opacity="0.14"/>`,
    // Martial-arts Gi & sash slightly shifted left so the coffee weapon shines cleanly on the right
    `<path d="M13 94 Q17 65 44 65 Q70 65 73 94 Z" fill="${p.gi}" stroke="#0f172a" stroke-width="1.2"/>`,
    `<path d="M35 66 L45 81 L55 66" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/>`,
    `<rect x="20" y="83" width="49" height="6" rx="2.5" fill="${p.sash}"/>`,
    // Flowing headband ribbons behind head
    `<path d="M23 36 Q12 31 11 40 Q17 42 24 40 Z" fill="${p.headband}"/>`,
    `<path d="M22 41 Q10 44 13 51 Q19 48 25 44 Z" fill="${p.headband}" opacity="0.88"/>`,
    // Expressive fighter face
    `<circle cx="45" cy="47" r="19.5" fill="${p.skin}" stroke="#451a03" stroke-width="1.1"/>`,
    buildFighterHairSvg(p),
    // Dojo Hachimaki Headband across forehead
    `<path d="M25 36 Q45 31 65 36 L65 41 Q45 36 25 41 Z" fill="${p.headband}"/>`,
    `<circle cx="45" cy="36.5" r="2.2" fill="#fde047"/>`,
    // Expressive eyes, determined eyebrows & playful grin
    `<path d="M32 45 L40 47.5 M58 45 L50 47.5" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>`,
    `<circle cx="37" cy="50" r="2.7" fill="#0f172a"/><circle cx="36" cy="49" r="0.9" fill="#ffffff"/>`,
    `<circle cx="53" cy="50" r="2.7" fill="#0f172a"/><circle cx="52" cy="49" r="0.9" fill="#ffffff"/>`,
    isFemale
      ? `<path d="M33.5 48.5 L31.5 47 M56.5 48.5 L58.5 47" stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"/>`
      : ``,
    isFemale
      ? `<ellipse cx="32" cy="55" rx="3" ry="1.6" fill="#fb7185" opacity="0.55"/><ellipse cx="58" cy="55" rx="3" ry="1.6" fill="#fb7185" opacity="0.55"/>`
      : ``,
    `<path d="M38 57 Q45 62.5 53 56.5" fill="none" stroke="#7c2d12" stroke-width="2.2" stroke-linecap="round"/>`,
    // Foreground Signature Coffee Tool Weapon
    buildDojoWeaponSvg(p),
    `</svg>`,
  ].join("");
}

export function getBaristaCartoonSvgDataUrl(presetId: number): string {
  const svg = buildBaristaCartoonSvg(presetId);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface AvatarCropTransform {
  zoom: number; // 1.0 to 3.0
  offsetX: number; // normalized -1..1 relative to crop box radius
  offsetY: number; // normalized -1..1 relative to crop box radius
  outputSize?: number;
}

export function computeCircularCropDrawRect(
  naturalWidth: number,
  naturalHeight: number,
  crop: AvatarCropTransform
): { drawX: number; drawY: number; drawW: number; drawH: number; size: number } {
  const size = Math.max(64, Math.round(crop.outputSize || 160));
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const zoom = Math.max(1, Math.min(4, Number.isFinite(crop.zoom) ? crop.zoom : 1));

  // Cover scale fills the square completely before zoom
  const coverScale = Math.max(size / safeW, size / safeH) * zoom;
  const drawW = safeW * coverScale;
  const drawH = safeH * coverScale;

  const maxShiftX = Math.max(0, (drawW - size) / 2);
  const maxShiftY = Math.max(0, (drawH - size) / 2);
  const clampedX = Math.max(-1, Math.min(1, Number.isFinite(crop.offsetX) ? crop.offsetX : 0));
  const clampedY = Math.max(-1, Math.min(1, Number.isFinite(crop.offsetY) ? crop.offsetY : 0));

  const drawX = (size - drawW) / 2 + clampedX * maxShiftX;
  const drawY = (size - drawH) / 2 + clampedY * maxShiftY;

  return { drawX, drawY, drawW, drawH, size };
}

export function renderCircularCroppedAvatar(
  source: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  crop: AvatarCropTransform
): string {
  const { drawX, drawY, drawW, drawH, size } = computeCircularCropDrawRect(
    naturalWidth,
    naturalHeight,
    crop
  );
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(source, drawX, drawY, drawW, drawH);
  ctx.restore();

  return canvas.toDataURL("image/jpeg", 0.86);
}

export function buildIdentityQrFilename(name: string): string {
  const slug =
    String(name || "user")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "user";
  return `${slug}_id.png`;
}

export async function generateIdentityQrPng(params: {
  role: "barista" | "customer";
  name: string;
  qrToken: string;
  subtitle?: string;
  avatarDataUrl?: string;
  initials?: string;
  accentColor?: string;
}): Promise<{ dataUrl: string; blob: Blob; fileName: string }> {
  const width = 460;
  const height = 620;
  const fileName = buildIdentityQrFilename(params.name);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create ID card canvas context");

  // Clean crisp white printable card
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const accent = params.accentColor || (params.role === "barista" ? "#d97706" : "#059669");
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 12);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Header brand + role badge
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("PantaRhei", 32, 54);

  const roleLabel = params.role === "barista" ? "BARISTA ID" : "CUSTOMER ID";
  ctx.fillStyle = accent;
  ctx.font = "bold 12px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(roleLabel, width - 32, 52);

  // Avatar circle (optional image or initials fallback)
  const cx = width / 2;
  const cy = 128;
  const r = 46;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = accent;
  ctx.stroke();

  if (params.avatarDataUrl && typeof Image !== "undefined") {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = params.avatarDataUrl!;
      });
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    } catch {
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 28px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(params.initials || params.name.slice(0, 2).toUpperCase(), cx, cy);
    }
  } else {
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(params.initials || params.name.slice(0, 2).toUpperCase(), cx, cy);
  }
  ctx.restore();

  // Name & subtitle
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 24px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const displayName =
    params.name.length > 26 ? `${params.name.slice(0, 25)}…` : params.name;
  ctx.fillText(displayName, cx, 206);

  if (params.subtitle) {
    ctx.fillStyle = "#475569";
    ctx.font = "13px ui-monospace, monospace";
    ctx.fillText(params.subtitle.slice(0, 38), cx, 228);
  }

  // High-contrast QR Code in center
  const qrSize = 270;
  const qrDataUrl = await QRCode.toDataURL(params.qrToken, {
    margin: 2,
    width: qrSize,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#ffffff" },
  });

  if (typeof Image !== "undefined") {
    try {
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = qrDataUrl;
      });
      ctx.drawImage(qrImg, (width - qrSize) / 2, 248, qrSize, qrSize);
    } catch {}
  }

  ctx.fillStyle = "#64748b";
  ctx.font = "12px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText("Scan at PantaRhei tablet camera", cx, 552);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px ui-monospace, monospace";
  ctx.fillText(params.qrToken, cx, 574);

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => {
      if (b && b.size > 0) {
        resolve(b);
        return;
      }
      resolve(new Blob([], { type: "image/png" }));
    }, "image/png");
  });

  return { dataUrl, blob, fileName };
}

export function downloadDataUrlPng(dataUrl: string, fileName: string): void {
  if (typeof document === "undefined") return;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
