import type { CategoryKind } from './categoryRepository';

export interface DefaultCategorySeed {
  readonly name: string;
  readonly kind: CategoryKind;
  readonly children: readonly string[];
}

export const DEFAULT_CATEGORY_SEEDS: readonly DefaultCategorySeed[] = [
  {
    name: 'Casa',
    kind: 'expense',
    children: [
      'Alquiler / Hipoteca',
      'Electricidad',
      'Agua',
      'Telecomunicaciones',
      'Comunidad y seguros',
    ],
  },
  {
    name: 'Alimentación',
    kind: 'expense',
    children: ['Supermercado', 'Restaurantes y cafés'],
  },
  {
    name: 'Transporte',
    kind: 'expense',
    children: ['Combustible', 'Transporte público', 'Mantenimiento y seguro'],
  },
  {
    name: 'Salud y bienestar',
    kind: 'expense',
    children: ['Farmacia', 'Consultas médicas'],
  },
  {
    name: 'Ocio y personal',
    kind: 'expense',
    children: ['Suscripciones', 'Compras', 'Ocio y viajes'],
  },
  {
    name: 'Ingresos',
    kind: 'income',
    children: ['Nómina', 'Otros ingresos'],
  },
];
