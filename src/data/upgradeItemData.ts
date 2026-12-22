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
  'bark',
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
  bark: { name: '바르크', role: '철갑·공병', element: 'STEEL' },
};

export const MAX_UPGRADE_LEVEL = 50;
export const MAX_STAR_TIER = 5;
export const UPGRADE_DISCOUNT_MULT = 0.7;
export const DUPLICATE_GEAR_GOLD_REFUND = 45;
export const CHEST_DUPLICATE_GOLD_REFUNDS: Record<ChestTier, number> = {
  common: 45,
  rare: 110,
  legend: 220,
};
export const DAILY_FREE_SUPPLY_CHESTS = 3;

export interface ChestDropWeights {
  readonly common: number;
  readonly rare: number;
  readonly epic: number;
  readonly legend: number;
}

export const CHEST_DROP_WEIGHTS: Record<ChestTier, ChestDropWeights> = {
  common: { common: 0.65, rare: 0.28, epic: 0.06, legend: 0.01 },
  rare: { common: 0, rare: 0.6, epic: 0.32, legend: 0.08 },
  legend: { common: 0, rare: 0, epic: 0.65, legend: 0.35 },
};

export interface ChestPurchaseCostSpec {
  readonly gold: number;
  readonly gears: number;
}

export const CHEST_PURCHASE_COSTS: Record<'common' | 'rare', ChestPurchaseCostSpec> = {
  common: { gold: 150, gears: 0 },
  rare: { gold: 380, gears: 2 },
};

export const CHEST_LABELS: Record<ChestTier, string> = {
  common: '일반 유물 상자',
  rare: '희귀 유물 상자',
  legend: '전설 유물 상자',
};

export type ResourceKey = 'gold' | 'gears' | 'steelPlates' | 'trainingTomes';

export interface ResourceDisplayMeta {
  readonly id: ResourceKey;
  readonly label: string;
  readonly colorHex: string;
  readonly usage: string;
  readonly sources: string;
}

export const RESOURCE_DISPLAY_META: Record<ResourceKey, ResourceDisplayMeta> = {
  gold: {
    id: 'gold',
    label: '금화',
    colorHex: '#f59e0b',
    usage: '마차 수리 · 대원 훈련 · 일반 보급상자',
    sources: '관문 정산 · 미니게임 · 중복 장비 환급',
  },
  gears: {
    id: 'gears',
    label: '고대 태엽',
    colorHex: '#0d9488',
    usage: '마차 정밀 돌파 · 대원 승급(★) · 희귀 보급상자',
    sources: '관문 승리/패배 정산 · 보스 격파 · 미니게임',
  },
  steelPlates: {
    id: 'steelPlates',
    label: '고대 태엽 (통합됨)',
    colorHex: '#0d9488',
    usage: '고대 태엽으로 통합됨 (기존 보유분 자동 환산)',
    sources: '고대 태엽으로 통합',
  },
  trainingTomes: {
    id: 'trainingTomes',
    label: '고대 태엽 (통합됨)',
    colorHex: '#0d9488',
    usage: '고대 태엽으로 통합됨 (기존 보유분 자동 환산)',
    sources: '고대 태엽으로 통합',
  },
};

export interface ChestPromoteCostSpec {
  readonly toTier: 'rare' | 'legend';
  readonly gold: number;
  readonly gears: number;
}

export const CHEST_PROMOTE_COSTS: Record<'common' | 'rare', ChestPromoteCostSpec> = {
  common: { toTier: 'rare', gold: 120, gears: 2 },
  rare: { toTier: 'legend', gold: 300, gears: 5 },
};

export const CHEST_MERGE_COUNT = 3;
