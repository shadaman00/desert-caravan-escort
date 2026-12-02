import type { CharacterId, ElementType } from './rosterSynergyData';

export type GearRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGEND';
export type ChestTier = 'common' | 'rare' | 'legend';
export type GearSlot = 'weapon' | 'trinket';

export const GEAR_RARITY_ORDER: readonly GearRarity[] = ['COMMON', 'RARE', 'EPIC', 'LEGEND'];

export interface GearRarityMeta {
  readonly id: GearRarity;
  readonly label: string;
  readonly colorHex: string;
  readonly statBonusPct: number;
}

export const GEAR_RARITY_META: Record<GearRarity, GearRarityMeta> = {
  COMMON: { id: 'COMMON', label: '일반', colorHex: '#94a3b8', statBonusPct: 0 },
  RARE: { id: 'RARE', label: '희귀', colorHex: '#38bdf8', statBonusPct: 0.1 },
  EPIC: { id: 'EPIC', label: '영웅', colorHex: '#c084fc', statBonusPct: 0.22 },
  LEGEND: { id: 'LEGEND', label: '전설', colorHex: '#facc15', statBonusPct: 0.38 },
};

export const CHARACTER_ORDER: readonly CharacterId[] = [
  'kasim',
  'tarek',
  'sera',
  'zara',
  'lili',
  'harun',
  'nadia',
  'aziz',
];

export const CHARACTER_DISPLAY_META: Record<
  CharacterId,
  { readonly name: string; readonly role: string; readonly element: ElementType }
> = {
  kasim: { name: '카심', role: '호위대장', element: 'SUN' },
  tarek: { name: '타리크', role: '전사·탱커', element: 'SAND' },
  sera: { name: '세라', role: '궁수·저격', element: 'STEEL' },
  zara: { name: '자라', role: '마법사·광역', element: 'WIND' },
  lili: { name: '릴리', role: '치유사·버퍼', element: 'OASIS' },
  harun: { name: '하룬', role: '대상인·보급', element: 'SAND' },
  nadia: { name: '나디아', role: '암살자·기습', element: 'WIND' },
  aziz: { name: '아지즈', role: '결계술사·제어', element: 'OASIS' },
};

export const MAX_UPGRADE_LEVEL = 50;
export const MAX_STAR_TIER = 5;
export const UPGRADE_DISCOUNT_MULT = 0.7;
export const DUPLICATE_GEAR_GOLD_REFUND = 45;
export const DAILY_FREE_SUPPLY_CHESTS = 3;

export interface ChestDropWeights {
  readonly common: number;
  readonly rare: number;
  readonly epic: number;
  readonly legend: number;
}

export const CHEST_DROP_WEIGHTS: Record<ChestTier, ChestDropWeights> = {
  common: { common: 0.7, rare: 0.25, epic: 0.05, legend: 0 },
  rare: { common: 0, rare: 0.55, epic: 0.35, legend: 0.1 },
  legend: { common: 0, rare: 0, epic: 0.35, legend: 0.65 },
};

export const CHEST_LABELS: Record<ChestTier, string> = {
  common: '일반 유물 상자',
  rare: '희귀 유물 상자',
  legend: '전설 유물 상자',
};
