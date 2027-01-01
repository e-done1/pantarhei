/**
 * PantaRhei Settings 2-Level Navigation Model
 *
 * Groups the 12 focused Settings sub-tabs under 4 primary category tabs
 * for crisp horizontal hierarchy and fast touch access on 1280×800 tablets.
 */

export type SettingsMainGroupId = "hardware" | "cockpit" | "people" | "system";

export type SettingsTabId =
  | "pairing"
  | "machine_care"
  | "equipment"
  | "brewing"
  | "appearance"
  | "screensaver"
  | "png_card"
  | "baristas"
  | "customers"
  | "plugins"
  | "ai"
  | "backup";

export interface SettingsSubTabMeta {
  id: SettingsTabId;
  label: string;
  group: SettingsMainGroupId;
}

export interface SettingsMainGroupMeta {
  id: SettingsMainGroupId;
  label: string;
  subTabs: SettingsSubTabMeta[];
}

export const SETTINGS_GROUPS: SettingsMainGroupMeta[] = [
  {
    id: "hardware",
    label: "Hardware",
    subTabs: [
      { id: "pairing", label: "Connections & Pairing", group: "hardware" },
      { id: "machine_care", label: "Machine Care & Updates", group: "hardware" },
      { id: "equipment", label: "Equipment", group: "hardware" },
    ],
  },
  {
    id: "cockpit",
    label: "Cockpit",
    subTabs: [
      { id: "brewing", label: "Brewing & Audio", group: "cockpit" },
      { id: "appearance", label: "Appearance", group: "cockpit" },
      { id: "screensaver", label: "Screensaver", group: "cockpit" },
      { id: "png_card", label: "Shot Card PNG", group: "cockpit" },
    ],
  },
  {
    id: "people",
    label: "People",
    subTabs: [
      { id: "baristas", label: "Baristas", group: "people" },
      { id: "customers", label: "Customers", group: "people" },
    ],
  },
  {
    id: "system",
    label: "System",
    subTabs: [
      { id: "plugins", label: "Plugins", group: "system" },
      { id: "ai", label: "Companion & AI", group: "system" },
      { id: "backup", label: "Backup & Sync", group: "system" },
    ],
  },
];

const TAB_TO_GROUP: Record<SettingsTabId, SettingsMainGroupId> = SETTINGS_GROUPS.reduce(
  (acc, grp) => {
    for (const sub of grp.subTabs) {
      acc[sub.id] = grp.id;
    }
    return acc;
  },
  {} as Record<SettingsTabId, SettingsMainGroupId>
);

export function getSettingsGroupForTab(tab: SettingsTabId): SettingsMainGroupId {
  return TAB_TO_GROUP[tab] ?? "cockpit";
}

export function getSubTabsForGroup(group: SettingsMainGroupId): SettingsSubTabMeta[] {
  return SETTINGS_GROUPS.find((g) => g.id === group)?.subTabs ?? SETTINGS_GROUPS[0].subTabs;
}

export function getDefaultTabForGroup(group: SettingsMainGroupId): SettingsTabId {
  const subs = getSubTabsForGroup(group);
  return subs[0]?.id ?? "appearance";
}
