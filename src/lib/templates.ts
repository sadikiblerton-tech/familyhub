// Default room + cleaning-task templates offered during onboarding and when
// adding a new area (spec sections 18-20). Purely client-side constants —
// selecting them just creates normal `areas` / `tasks` rows.

export interface AreaTemplate {
  key: string;
  name: string;
  icon: string;
}

export const AREA_TEMPLATES: AreaTemplate[] = [
  { key: "kueche", name: "Küche", icon: "utensils" },
  { key: "bad", name: "Badezimmer", icon: "bath" },
  { key: "wohnzimmer", name: "Wohnzimmer", icon: "sofa" },
  { key: "schlafzimmer", name: "Schlafzimmer", icon: "bed" },
  { key: "kinderzimmer", name: "Kinderzimmer", icon: "baby" },
  { key: "flur", name: "Flur", icon: "door-open" },
  { key: "balkon", name: "Balkon", icon: "trees" },
  { key: "keller", name: "Keller", icon: "box" },
  { key: "waschkueche", name: "Waschküche", icon: "washing-machine" },
  { key: "garage", name: "Garage", icon: "car" },
];

export const AREA_TASK_TEMPLATES: Record<string, string[]> = {
  bad: [
    "WC reinigen",
    "Dusche reinigen",
    "Lavabo reinigen",
    "Spiegel reinigen",
    "Boden reinigen",
    "Handtücher wechseln",
    "Abfluss reinigen",
  ],
  kueche: [
    "Arbeitsflächen reinigen",
    "Herd reinigen",
    "Spüle reinigen",
    "Boden reinigen",
    "Kühlschrank reinigen",
    "Backofen reinigen",
    "Geschirrspüler reinigen",
    "Abfall entsorgen",
  ],
  wohnzimmer: ["Aufräumen", "Staubsaugen", "Boden reinigen", "Staub wischen", "Sofa reinigen"],
  schlafzimmer: ["Staubsaugen", "Bettwäsche wechseln", "Staub wischen"],
  kinderzimmer: [
    "Aufräumen",
    "Staubsaugen",
    "Boden reinigen",
    "Bettwäsche wechseln",
    "Spielsachen sortieren",
  ],
};

export const SHOPPING_CATEGORIES = [
  "Lebensmittel",
  "Getränke",
  "Kinder",
  "Haushalt",
  "Drogerie",
  "Apotheke",
  "Sonstiges",
];

export const COMMON_INVENTORY_ITEMS = [
  "Windeln",
  "Feuchttücher",
  "Waschmittel",
  "Toilettenpapier",
  "Müllsäcke",
  "Spülmaschinentabs",
  "Babynahrung",
];
