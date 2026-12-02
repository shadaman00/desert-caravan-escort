import type { AssetKey } from './masterData';
import type { WagonTurretType } from './saveStore';

export type ElementType = 'SUN' | 'SAND' | 'STEEL' | 'OASIS' | 'WIND';

export type CharacterId =
  | 'kasim'
  | 'tarek'
  | 'sera'
  | 'zara'
  | 'lili'
  | 'harun'
  | 'nadia'
  | 'aziz';

export type SupportCharacterId =
  | 'tarek'
  | 'sera'
  | 'zara'
  | 'lili'
  | 'harun'
  | 'nadia'
  | 'aziz';

export type TeamSide = 'PLAYER' | 'ENEMY';
export type RoleArchetype =
  | 'TANK'
  | 'SNIPER'
  | 'MAGE'
  | 'HEALER'
  | 'UTILITY'
  | 'ASSASSIN'
  | 'CONTROLLER';

/** Default starter 4-mercenary squad order (preserved for Phase 2 unit tests). */
export const SUPPORT_ORDER: readonly SupportCharacterId[] = ['tarek', 'sera', 'zara', 'lili'];

/** Full 7-mercenary recruitable pool order. */
export const ALL_MERCENARY_ORDER: readonly SupportCharacterId[] = [
  'tarek',
  'sera',
  'zara',
  'lili',
  'harun',
  'nadia',
  'aziz',
];

export const ELEMENT_ORDER: readonly ElementType[] = ['SUN', 'SAND', 'STEEL', 'OASIS', 'WIND'];

export interface ElementMeta {
  readonly id: ElementType;
  readonly name: string;
  readonly hanja: string;
  readonly colorHex: string;
  readonly badgeBg: string;
  readonly icon: string;
}

export const ELEMENT_META: Record<ElementType, ElementMeta> = {
  SUN: { id: 'SUN', name: '태양', hanja: '火', colorHex: '#f97316', badgeBg: 'rgba(249,115,22,0.22)', icon: '☀' },
  SAND: { id: 'SAND', name: '모래', hanja: '土', colorHex: '#eab308', badgeBg: 'rgba(234,179,8,0.22)', icon: '⛰' },
  STEEL: { id: 'STEEL', name: '강철', hanja: '金', colorHex: '#94a3b8', badgeBg: 'rgba(148,163,184,0.25)', icon: '⚔' },
  OASIS: { id: 'OASIS', name: '오아시스', hanja: '水', colorHex: '#38bdf8', badgeBg: 'rgba(56,189,248,0.22)', icon: '💧' },
  WIND: { id: 'WIND', name: '폭풍', hanja: '風', colorHex: '#2dd4bf', badgeBg: 'rgba(45,212,191,0.22)', icon: '🌪' },
};

export type ElementPairId =
  | 'WIND_SUN'
  | 'SUN_SAND'
  | 'SAND_STEEL'
  | 'STEEL_OASIS'
  | 'OASIS_WIND';

export interface ElementSynergyPairSpec {
  readonly id: ElementPairId;
  readonly a: ElementType;
  readonly b: ElementType;
  readonly name: string;
  readonly effectA: string;
  readonly effectB: string;
  readonly colorHex: string;
}

export const ELEMENT_SYNERGY_PAIRS: readonly ElementSynergyPairSpec[] = [
  {
    id: 'WIND_SUN',
    a: 'WIND',
    b: 'SUN',
    name: '풍화 공명 (폭풍 ↔ 태양)',
    effectA: '폭풍: 치명타 +15% · 공속 +12%',
    effectB: '태양: 포탑 연사속도 +18%',
    colorHex: '#fb923c',
  },
  {
    id: 'SUN_SAND',
    a: 'SUN',
    b: 'SAND',
    name: '열토 결속 (태양 ↔ 모래)',
    effectA: '태양: 궁극기 충전 +20% · ATK +10%',
    effectB: '모래: 피해감소 +15% · 마차 호위 강화',
    colorHex: '#f59e0b',
  },
  {
    id: 'SAND_STEEL',
    a: 'SAND',
    b: 'STEEL',
    name: '사철 장갑 (모래 ↔ 강철)',
    effectA: '모래: 최대 HP·보호막 +20%',
    effectB: '강철: 방어 관통 +25% · 사거리 +10%',
    colorHex: '#eab308',
  },
  {
    id: 'STEEL_OASIS',
    a: 'STEEL',
    b: 'OASIS',
    name: '냉금 조율 (강철 ↔ 오아시스)',
    effectA: '강철: ATK +15% · 치명타 피해 1.55x',
    effectB: '오아시스: 치유·결계 쿨타임 -15%',
    colorHex: '#38bdf8',
  },
  {
    id: 'OASIS_WIND',
    a: 'OASIS',
    b: 'WIND',
    name: '수풍 조화 (오아시스 ↔ 폭풍)',
    effectA: '오아시스: 보호막/둔화 지속 +25%',
    effectB: '폭풍: 스킬 반경 +20% · 스킬 피해 +20%',
    colorHex: '#2dd4bf',
  },
];

/** Star Counter Cycle: SUN ▶ STEEL ▶ WIND ▶ SAND ▶ OASIS ▶ SUN */
export const ELEMENT_COUNTER_MAP: Record<ElementType, ElementType> = {
  SUN: 'STEEL',
  STEEL: 'WIND',
  WIND: 'SAND',
  SAND: 'OASIS',
  OASIS: 'SUN',
};

export const COUNTER_ADVANTAGE_MULT = 1.3;
export const COUNTER_DISADVANTAGE_MULT = 0.85;

export function computeElementCounterMult(
  attacker: ElementType,
  defender: ElementType
): number {
  if (ELEMENT_COUNTER_MAP[attacker] === defender) {
    return COUNTER_ADVANTAGE_MULT;
  }
  if (ELEMENT_COUNTER_MAP[defender] === attacker) {
    return COUNTER_DISADVANTAGE_MULT;
  }
  return 1.0;
}

export const TURRET_ELEMENT_MAP: Record<WagonTurretType, ElementType> = {
  HARPOON: 'STEEL',
  LASER: 'SUN',
  MORTAR: 'SAND',
};

export const CHARACTER_ELEMENT_MAP: Record<CharacterId, ElementType> = {
  kasim: 'SUN',
  tarek: 'SAND',
  sera: 'STEEL',
  zara: 'WIND',
  lili: 'OASIS',
  harun: 'SAND',
  nadia: 'WIND',
  aziz: 'OASIS',
};

export interface DeckPresetSpec {
  readonly id: 'BALANCED' | 'ASSAULT' | 'LOOT' | 'CONTROL';
  readonly name: string;
  readonly desc: string;
  readonly squad: readonly [SupportCharacterId, SupportCharacterId, SupportCharacterId, SupportCharacterId];
}

export const DECK_PRESETS: readonly DeckPresetSpec[] = [
  {
    id: 'BALANCED',
    name: '균형 오행 덱',
    desc: '5원소 완전 공명 기본 편성',
    squad: ['tarek', 'sera', 'zara', 'lili'],
  },
  {
    id: 'ASSAULT',
    name: '폭풍 속공 덱',
    desc: '나디아 후열 암살 + 쌍폭풍 극딜',
    squad: ['tarek', 'sera', 'nadia', 'lili'],
  },
  {
    id: 'LOOT',
    name: '황금 약탈 덱',
    desc: '하룬 금화 +15% & 보급 파밍',
    squad: ['harun', 'sera', 'zara', 'lili'],
  },
  {
    id: 'CONTROL',
    name: '오아시스 철벽 덱',
    desc: '아지즈 둔화 결계 + 쌍오아시스 제어',
    squad: ['tarek', 'sera', 'nadia', 'aziz'],
  },
];

export const FINAL_CAMPAIGN_STAGE = 6;
export const BOSS_SHOCKWAVE_INTERVAL_SEC = 8.0;
export const BOSS_SHOCKWAVE_RADIUS_PX = 195;
export const BOSS_SHOCKWAVE_DAMAGE = 75;

export const RESPAWN_DURATION_SEC = 8.0;
export const AI_EVAL_INTERVAL_SEC = 0.15;
export const MANUAL_LOCKON_DAMAGE_MULT = 1.25;
export const SUDDEN_DEATH_DAMAGE_MULT = 1.5;
export const WEAK_MARK_DURATION_SEC = 6.0;
export const WEAK_MARK_SERA_CRIT_MULT = 1.6;
export const WEAK_MARK_SERA_PEN = 0.3;

export interface SupportUnitSpec {
  readonly id: SupportCharacterId;
  readonly name: string;
  readonly role: string;
  readonly archetype: RoleArchetype;
  readonly element: ElementType;
  readonly assetKey: AssetKey;
  readonly colorHex: string;
  readonly radiusPx: number;
  readonly baseHp: number;
  readonly hpPerLv: number;
  readonly baseAtk: number;
  readonly atkPerLv: number;
  readonly baseDef: number;
  readonly defPerLv: number;
  readonly moveSpeed: number;
  readonly attackRangePx: number;
  readonly attackCooldownSec: number;
  readonly skillName: string;
  readonly skillCooldownSec: number;
  readonly spawnOffset: { readonly dx: number; readonly dy: number };
}

export const SUPPORT_UNIT_SPECS: Record<SupportCharacterId, SupportUnitSpec> = {
  tarek: {
    id: 'tarek',
    name: '타리크',
    role: '전사·탱커',
    archetype: 'TANK',
    element: 'SAND',
    assetKey: 'CHAR_TAREK',
    colorHex: '#E53935',
    radiusPx: 18,
    baseHp: 420,
    hpPerLv: 38,
    baseAtk: 24,
    atkPerLv: 3,
    baseDef: 16,
    defPerLv: 1.5,
    moveSpeed: 112,
    attackRangePx: 42,
    attackCooldownSec: 0.95,
    skillName: '방패 충격파',
    skillCooldownSec: 7.0,
    spawnOffset: { dx: 64, dy: -26 },
  },
  sera: {
    id: 'sera',
    name: '세라',
    role: '궁수·저격',
    archetype: 'SNIPER',
    element: 'STEEL',
    assetKey: 'CHAR_SERA',
    colorHex: '#43A047',
    radiusPx: 18,
    baseHp: 260,
    hpPerLv: 22,
    baseAtk: 26,
    atkPerLv: 3.5,
    baseDef: 8,
    defPerLv: 0.8,
    moveSpeed: 118,
    attackRangePx: 220,
    attackCooldownSec: 0.8,
    skillName: '관통 속사',
    skillCooldownSec: 6.0,
    spawnOffset: { dx: -24, dy: -66 },
  },
  zara: {
    id: 'zara',
    name: '자라',
    role: '마법사·광역',
    archetype: 'MAGE',
    element: 'WIND',
    assetKey: 'CHAR_ZARA',
    colorHex: '#8E24AA',
    radiusPx: 18,
    baseHp: 250,
    hpPerLv: 21,
    baseAtk: 24,
    atkPerLv: 3.2,
    baseDef: 8,
    defPerLv: 0.8,
    moveSpeed: 108,
    attackRangePx: 180,
    attackCooldownSec: 1.1,
    skillName: '열사 모래폭풍',
    skillCooldownSec: 8.0,
    spawnOffset: { dx: -56, dy: 58 },
  },
  lili: {
    id: 'lili',
    name: '릴리',
    role: '치유사·버퍼',
    archetype: 'HEALER',
    element: 'OASIS',
    assetKey: 'CHAR_LILI',
    colorHex: '#FDD835',
    radiusPx: 18,
    baseHp: 270,
    hpPerLv: 24,
    baseAtk: 14,
    atkPerLv: 2,
    baseDef: 9,
    defPerLv: 1,
    moveSpeed: 114,
    attackRangePx: 190,
    attackCooldownSec: 1.05,
    skillName: '태양빛 치유파',
    skillCooldownSec: 6.5,
    spawnOffset: { dx: -68, dy: -10 },
  },
  harun: {
    id: 'harun',
    name: '하룬',
    role: '대상인·보급',
    archetype: 'UTILITY',
    element: 'SAND',
    assetKey: 'CHAR_HARUN',
    colorHex: '#f59e0b',
    radiusPx: 18,
    baseHp: 310,
    hpPerLv: 28,
    baseAtk: 22,
    atkPerLv: 2.8,
    baseDef: 11,
    defPerLv: 1.1,
    moveSpeed: 115,
    attackRangePx: 150,
    attackCooldownSec: 0.95,
    skillName: '황금 보급·모래지뢰',
    skillCooldownSec: 7.5,
    spawnOffset: { dx: -38, dy: 44 },
  },
  nadia: {
    id: 'nadia',
    name: '나디아',
    role: '암살자·기습',
    archetype: 'ASSASSIN',
    element: 'WIND',
    assetKey: 'CHAR_NADIA',
    colorHex: '#14b8a6',
    radiusPx: 17,
    baseHp: 255,
    hpPerLv: 22,
    baseAtk: 31,
    atkPerLv: 4.0,
    baseDef: 7,
    defPerLv: 0.7,
    moveSpeed: 142,
    attackRangePx: 46,
    attackCooldownSec: 0.65,
    skillName: '질풍 쌍단검 난무',
    skillCooldownSec: 5.5,
    spawnOffset: { dx: 46, dy: 52 },
  },
  aziz: {
    id: 'aziz',
    name: '아지즈',
    role: '결계술사·제어',
    archetype: 'CONTROLLER',
    element: 'OASIS',
    assetKey: 'CHAR_AZIZ',
    colorHex: '#0ea5e9',
    radiusPx: 18,
    baseHp: 285,
    hpPerLv: 25,
    baseAtk: 20,
    atkPerLv: 2.6,
    baseDef: 11,
    defPerLv: 1.1,
    moveSpeed: 110,
    attackRangePx: 185,
    attackCooldownSec: 1.05,
    skillName: '수류 약화 결계',
    skillCooldownSec: 7.2,
    spawnOffset: { dx: -44, dy: -52 },
  },
};

export interface EnemyUnitDisplaySpec {
  readonly name: string;
  readonly role: string;
  readonly assetKey: AssetKey;
}

export const ENEMY_UNIT_DISPLAY_SPECS: Record<SupportCharacterId, EnemyUnitDisplaySpec> = {
  tarek: { name: '모래 약탈병', role: '약탈·전위', assetKey: 'ENEMY_RAIDER' },
  sera: { name: '협곡 저격병', role: '약탈·원거리', assetKey: 'ENEMY_RAIDER' },
  zara: { name: '신기루 술사', role: '신기루·마법', assetKey: 'BOSS_MIRAGE' },
  lili: { name: '전갈 주술사', role: '독침·지원', assetKey: 'BOSS_SCORPION' },
  harun: { name: '암시장 밀수꾼', role: '약탈·화약', assetKey: 'ENEMY_RAIDER' },
  nadia: { name: '사막 그림자단', role: '약탈·기습', assetKey: 'ENEMY_RAIDER' },
  aziz: { name: '저주 결계사', role: '신기루·제어', assetKey: 'BOSS_MIRAGE' },
};

export interface StageEnemyScoutInfo {
  readonly stage: number;
  readonly leaderName: string;
  readonly leaderElement: ElementType;
  readonly squadElements: readonly [ElementType, ElementType, ElementType, ElementType];
  readonly recommendedCounter: ElementType;
  readonly recommendedTurret: WagonTurretType;
  readonly hint: string;
}

const ENDLESS_SCOUT_ROTATION: readonly ElementType[] = ['STEEL', 'WIND', 'SAND', 'SUN', 'OASIS'];

export function getCounterAttackerElement(target: ElementType): ElementType {
  for (const el of ELEMENT_ORDER) {
    if (ELEMENT_COUNTER_MAP[el] === target) return el;
  }
  return 'SUN';
}

export function getStageEnemyScout(stage: number): StageEnemyScoutInfo {
  const s = Math.max(1, Math.floor(stage));
  let leaderName = '약탈단 대장 마차';
  let leaderElement: ElementType = 'STEEL';
  let squadElements: [ElementType, ElementType, ElementType, ElementType] = [
    'SAND',
    'STEEL',
    'WIND',
    'OASIS',
  ];

  if (s <= 2) {
    leaderElement = 'STEEL';
    squadElements = ['SAND', 'STEEL', 'SAND', 'OASIS'];
  } else if (s <= 4) {
    leaderName = '협곡 약탈대장';
    leaderElement = 'WIND';
    squadElements = ['SAND', 'WIND', 'WIND', 'STEEL'];
  } else if (s === 5) {
    leaderName = '정예 중장갑 마차';
    leaderElement = 'SAND';
    squadElements = ['SAND', 'SAND', 'OASIS', 'STEEL'];
  } else if (s === 6) {
    leaderName = '아포피스 모래폭풍 군주';
    leaderElement = 'SUN';
    squadElements = ['STEEL', 'SUN', 'WIND', 'OASIS'];
  } else {
    leaderName = `무한 정복단 (S${s})`;
    leaderElement = ENDLESS_SCOUT_ROTATION[(s - 7) % ENDLESS_SCOUT_ROTATION.length];
    const nextEl = ELEMENT_COUNTER_MAP[leaderElement];
    squadElements = [leaderElement, nextEl, 'SAND', 'WIND'];
  }

  const recommendedCounter = getCounterAttackerElement(leaderElement);
  const recommendedTurret: WagonTurretType =
    recommendedCounter === 'SUN'
      ? 'LASER'
      : recommendedCounter === 'SAND'
        ? 'MORTAR'
        : 'HARPOON';
  const counterMeta = ELEMENT_META[recommendedCounter];
  const leaderMeta = ELEMENT_META[leaderElement];

  return {
    stage: s,
    leaderName,
    leaderElement,
    squadElements,
    recommendedCounter,
    recommendedTurret,
    hint: `적 대장 [${leaderMeta.icon}${leaderMeta.name}] 약점 → ${counterMeta.icon}${counterMeta.name}(+30%) 추천!`,
  };
}

export interface WagonTurretCombatSpec {
  readonly type: WagonTurretType;
  readonly name: string;
  readonly atk: number;
  readonly atkPerLv: number;
  readonly cooldownSec: number;
  readonly rangePx: number;
  readonly projSpeed: number;
  readonly splashRadius: number;
  readonly armorPen: number;
  readonly blocksOnObstacle: boolean;
  readonly colorHex: string;
}

export const WAGON_TURRET_COMBAT_SPECS: Record<WagonTurretType, WagonTurretCombatSpec> = {
  HARPOON: {
    type: 'HARPOON',
    name: '고대 작살포',
    atk: 44,
    atkPerLv: 5,
    cooldownSec: 0.8,
    rangePx: 360,
    projSpeed: 560,
    splashRadius: 0,
    armorPen: 0.4,
    blocksOnObstacle: true,
    colorHex: '#facc15',
  },
  LASER: {
    type: 'LASER',
    name: '열선 레이저',
    atk: 13,
    atkPerLv: 1.9,
    cooldownSec: 0.25,
    rangePx: 320,
    projSpeed: 840,
    splashRadius: 0,
    armorPen: 0.35,
    blocksOnObstacle: true,
    colorHex: '#38bdf8',
  },
  MORTAR: {
    type: 'MORTAR',
    name: '화염 박격포',
    atk: 74,
    atkPerLv: 8,
    cooldownSec: 1.35,
    rangePx: 390,
    projSpeed: 430,
    splashRadius: 82,
    armorPen: 0.3,
    blocksOnObstacle: false,
    colorHex: '#f97316',
  },
};

export type SynergyLinkId =
  | 'IRON_ESCORT'
  | 'GUARDIAN_BLESSING'
  | 'SOLAR_RESONANCE'
  | 'HEAT_MARK'
  | 'TARGET_BARRAGE';

export const SYNERGY_BEAM_DURATION_SEC = 1.2;
export const SYNERGY_BEAM_POOL_CAPACITY = 10;
export const SYNERGY_ESCORT_RADIUS_PX = 140;
export const SYNERGY_BUFF_DURATION_SEC = 5.0;
export const SYNERGY_FULL_SURVIVAL_ATK_BONUS = 0.15;
export const SYNERGY_FULL_SURVIVAL_SPEED_BONUS = 0.1;
export const SYNERGY_SERA_CRITS_REQUIRED = 3;

export interface SynergyLinkMeta {
  readonly id: SynergyLinkId;
  readonly from: CharacterId;
  readonly to: CharacterId;
  readonly name: string;
  readonly shortLabel: string;
  readonly durationSec: number;
  readonly baseEffectDesc: string;
  readonly colorHex: string;
}

export const SYNERGY_LINK_SPECS: readonly SynergyLinkMeta[] = [
  {
    id: 'IRON_ESCORT',
    from: 'kasim',
    to: 'tarek',
    name: '철벽 호위',
    shortLabel: '철벽',
    durationSec: 0,
    baseEffectDesc: '타리크 방어 +25%, 마차 피해 20% 대리 흡수',
    colorHex: '#D97706',
  },
  {
    id: 'GUARDIAN_BLESSING',
    from: 'tarek',
    to: 'lili',
    name: '수호 축복',
    shortLabel: '축복',
    durationSec: 5.0,
    baseEffectDesc: '릴리 치유 쿨타임 -15%, 보호막 흡수량 +20%',
    colorHex: '#EAB308',
  },
  {
    id: 'SOLAR_RESONANCE',
    from: 'lili',
    to: 'zara',
    name: '태양 공명',
    shortLabel: '공명',
    durationSec: 5.0,
    baseEffectDesc: '자라 스킬 반경 +25%, 스킬 피해 +20%',
    colorHex: '#9333EA',
  },
  {
    id: 'HEAT_MARK',
    from: 'zara',
    to: 'sera',
    name: '열사 각인',
    shortLabel: '각인',
    durationSec: 6.0,
    baseEffectDesc: '세라 각인 대상 확정 치명타 1.6x, 방관 +30%',
    colorHex: '#16A34A',
  },
  {
    id: 'TARGET_BARRAGE',
    from: 'sera',
    to: 'kasim',
    name: '표적 포화',
    shortLabel: '포화',
    durationSec: 5.0,
    baseEffectDesc: '카심 주포 연사 +30%, 대장 궁극기 게이지 +15%',
    colorHex: '#0891B2',
  },
];

export function computeSynergyLinkTier(starA: number, starB: number): number {
  const safeA = Math.max(1, Math.min(5, Math.floor(starA)));
  const safeB = Math.max(1, Math.min(5, Math.floor(starB)));
  return Math.min(safeA, safeB);
}

export function computeSynergyScale(tier: number): number {
  const safeTier = Math.max(1, Math.min(5, Math.floor(tier)));
  return 1 + 0.15 * (safeTier - 1);
}

export interface ComputedSupportStats {
  hp: number;
  atk: number;
  def: number;
}

export function computeSupportStats(
  id: SupportCharacterId,
  level: number,
  team: TeamSide,
  stage = 1
): ComputedSupportStats {
  const spec = SUPPORT_UNIT_SPECS[id];
  const lv = Math.max(1, Math.floor(level));
  const rawHp = spec.baseHp + (lv - 1) * spec.hpPerLv;
  const rawAtk = spec.baseAtk + (lv - 1) * spec.atkPerLv;
  const rawDef = spec.baseDef + (lv - 1) * spec.defPerLv;

  if (team === 'ENEMY') {
    const safeStage = Math.max(1, Math.floor(stage));
    const stageHpMult = safeStage === 1 ? 0.85 : 0.85 + (safeStage - 1) * 0.13;
    const stageAtkMult = safeStage === 1 ? 0.72 : 0.72 + (safeStage - 1) * 0.11;
    return {
      hp: Math.round(rawHp * stageHpMult),
      atk: Math.round(rawAtk * stageAtkMult),
      def: Math.round(rawDef * stageHpMult),
    };
  }

  return {
    hp: Math.round(rawHp),
    atk: Math.round(rawAtk),
    def: Math.round(rawDef),
  };
}

export function getEnemyTurretAtkScale(stage: number): number {
  const safeStage = Math.max(1, Math.floor(stage));
  return safeStage === 1 ? 0.72 : 0.72 + (safeStage - 1) * 0.11;
}
