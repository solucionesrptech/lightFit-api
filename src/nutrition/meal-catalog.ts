export const MEAL_SLOTS = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;

export type MealSlotId = (typeof MEAL_SLOTS)[number];

export type MealTemplate = {
  id: string;
  name: string;
  slots: readonly MealSlotId[];
  kcal: number;
  proteinG: number;
  portionLabel: string;
};

export const MEAL_TEMPLATES: readonly MealTemplate[] = [
  {
    id: 'huevos-pan-palta',
    name: 'Huevos, marraqueta y palta',
    slots: ['BREAKFAST'],
    kcal: 420,
    proteinG: 22,
    portionLabel: '2 huevos + 1 marraqueta + 1/2 palta',
  },
  {
    id: 'yogurt-avena',
    name: 'Yogur natural con avena y fruta',
    slots: ['BREAKFAST', 'SNACK'],
    kcal: 320,
    proteinG: 18,
    portionLabel: '1 yogur + 40 g avena + 1 fruta',
  },
  {
    id: 'leche-marraqueta',
    name: 'Marraqueta y café con leche',
    slots: ['BREAKFAST'],
    kcal: 380,
    proteinG: 12,
    portionLabel: '1 marraqueta + 200 ml leche',
  },
  {
    id: 'tostadas-queso',
    name: 'Tostadas con queso fresco',
    slots: ['BREAKFAST'],
    kcal: 350,
    proteinG: 20,
    portionLabel: '2 tostadas + 60 g queso',
  },
  {
    id: 'cazuela-vacuno',
    name: 'Cazuela de vacuno',
    slots: ['LUNCH'],
    kcal: 520,
    proteinG: 38,
    portionLabel: '1 plato (carne, papa, zapallo)',
  },
  {
    id: 'arroz-pollo',
    name: 'Arroz con pollo',
    slots: ['LUNCH', 'DINNER'],
    kcal: 580,
    proteinG: 36,
    portionLabel: '1 plato (150 g pollo + 1 taza arroz)',
  },
  {
    id: 'porotos-riendas',
    name: 'Porotos con riendas',
    slots: ['LUNCH'],
    kcal: 610,
    proteinG: 24,
    portionLabel: '1 plato',
  },
  {
    id: 'lentejas-ensalada',
    name: 'Lentejas con ensalada',
    slots: ['LUNCH'],
    kcal: 490,
    proteinG: 28,
    portionLabel: '1 plato + ensalada',
  },
  {
    id: 'completa',
    name: 'Completa',
    slots: ['LUNCH', 'SNACK'],
    kcal: 650,
    proteinG: 22,
    portionLabel: '1 unidad',
  },
  {
    id: 'omelette-ensalada',
    name: 'Omelette y ensalada',
    slots: ['DINNER', 'BREAKFAST'],
    kcal: 420,
    proteinG: 28,
    portionLabel: '3 huevos + ensalada',
  },
  {
    id: 'pescado-pure',
    name: 'Merluza a la plancha con puré',
    slots: ['DINNER'],
    kcal: 480,
    proteinG: 34,
    portionLabel: '150 g pescado + 1 taza puré',
  },
  {
    id: 'pollo-verduras',
    name: 'Pechuga de pollo y verduras',
    slots: ['DINNER'],
    kcal: 450,
    proteinG: 40,
    portionLabel: '150 g pechuga + verduras',
  },
  {
    id: 'sandwich-pavo',
    name: 'Sándwich de pavo',
    slots: ['DINNER', 'SNACK'],
    kcal: 390,
    proteinG: 26,
    portionLabel: '2 rebanadas pan + 80 g pavo',
  },
  {
    id: 'yogurt-fruta',
    name: 'Yogur y fruta',
    slots: ['SNACK'],
    kcal: 180,
    proteinG: 10,
    portionLabel: '1 yogur + 1 fruta',
  },
  {
    id: 'huevo-duro-fruta',
    name: 'Huevo duro y fruta',
    slots: ['SNACK'],
    kcal: 160,
    proteinG: 12,
    portionLabel: '1 huevo + 1 fruta',
  },
  {
    id: 'pan-palta',
    name: 'Pan con palta',
    slots: ['SNACK', 'BREAKFAST'],
    kcal: 220,
    proteinG: 6,
    portionLabel: '1 rebanada + 1/3 palta',
  },
];

export function isMealSlotId(value: string): value is MealSlotId {
  return (MEAL_SLOTS as readonly string[]).includes(value);
}

export function getTemplateById(id: string): MealTemplate | null {
  return MEAL_TEMPLATES.find((item) => item.id === id) ?? null;
}

export function templatesForSlot(slot: MealSlotId): MealTemplate[] {
  return MEAL_TEMPLATES.filter((item) => item.slots.includes(slot));
}
