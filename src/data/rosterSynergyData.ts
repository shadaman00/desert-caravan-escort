import type { ArenaMapId } from './arenaMapData';
import {
  ENDGAME_BASE_TURRET_SCALE,
  STAGE_SPECS,
  computeEnemyScenarioWagonDef,
  computeEnemyScenarioWagonHp,
  computeMultiCoreCounterMult,
  getStageScenarioSpec,
  type EnemyEscortSpec,
  type EnemyGimmickKind,
  type EnemyLinkTierKind,
  type EnemyScenarioAct,
  type EnemyStageScenarioSpec,
} from './enemyStageScenarios';
import type { AssetKey } from './masterData';
import type { WagonTurretType } from './saveStore';

export {
  ENDGAME_BASE_TURRET_SCALE,
  STAGE_SPECS,
  computeEnemyScenarioWagonDef,
  computeEnemyScenarioWagonHp,
  computeMultiCoreCounterMult,
  getStageScenarioSpec,
  type EnemyEscortSpec,
  type EnemyGimmickKind,
  type EnemyLinkTierKind,
  type EnemyScenarioAct,
  type EnemyStageScenarioSpec,
};

export type ElementType = 'SUN' | 'SAND' | 'STEEL' | 'OASIS' | 'WIND';

export type CharacterId =
  | 'kasim'
  | 'tarek'
  | 'sera'
  | 'zara'
  | 'lili'
  | 'harun'
  | 'nadia'
  | 'aziz'
  | 'bark';

export type SupportCharacterId =
  | 'tarek'
  | 'sera'
  | 'zara'
  | 'lili'
  | 'harun'
  | 'nadia'
  | 'aziz'
  | 'bark';

export type TeamSide = 'PLAYER' | 'ENEMY';
export type RoleArchetype =
  | 'TANK'
  | 'SNIPER'
  | 'MAGE'
  | 'HEALER'
  | 'UTILITY'
  | 'ASSASSIN'
  | 'CONTROLLER'
  | 'BREAKER';

/** Default starter 4-mercenary squad order (preserved for Phase 2 unit tests). */
export const SUPPORT_ORDER: readonly SupportCharacterId[] = ['tarek', 'sera', 'zara', 'lili'];

/** Full 8-mercenary recruitable pool order (total 9 heroes incl. captain kasim). */
export const ALL_MERCENARY_ORDER: readonly SupportCharacterId[] = [
  'tarek',
  'sera',
  'zara',
  'lili',
  'harun',
  'nadia',
  'aziz',
  'bark',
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
    name: '화염 돌풍 (폭풍 ↔ 태양)',
    effectA: '폭풍: 치명타 +15% · 공속 +12%',
    effectB: '태양: 포탑 연사속도 +18%',
    colorHex: '#fb923c',
  },
  {
    id: 'SUN_SAND',
    a: 'SUN',
    b: 'SAND',
    name: '태양 대지 (태양 ↔ 모래)',
    effectA: '태양: 궁극기 충전 +20% · ATK +10%',
    effectB: '모래: 피해감소 +15% · 마차 호위 강화',
    colorHex: '#f59e0b',
  },
  {
    id: 'SAND_STEEL',
    a: 'SAND',
    b: 'STEEL',
    name: '모래 강철 (모래 ↔ 강철)',
    effectA: '모래: 최대 HP·보호막 +20%',
    effectB: '강철: 방어 관통 +25% · 사거리 +10%',
    colorHex: '#eab308',
  },
  {
    id: 'STEEL_OASIS',
    a: 'STEEL',
    b: 'OASIS',
    name: '강철 오아시스 (강철 ↔ 오아시스)',
    effectA: '강철: ATK +15% · 치명타 피해 1.55x',
    effectB: '오아시스: 치유·결계 쿨타임 -15%',
    colorHex: '#38bdf8',
  },
  {
    id: 'OASIS_WIND',
    a: 'OASIS',
    b: 'WIND',
    name: '물결 폭풍 (오아시스 ↔ 폭풍)',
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

export const COUNTER_ADVANTAGE_MULT = 1.38;
export const COUNTER_DISADVANTAGE_MULT = 0.78;

export const ESCORT_HP_MULTS: readonly number[] = [
  0.85, 1.05, 1.3, 1.6, 1.95, 2.35, 2.8, 3.3, 3.85, 4.45,
];
export const ESCORT_ATK_MULTS: readonly number[] = [
  0.72, 0.88, 1.06, 1.26, 1.48, 1.72, 1.98, 2.26, 2.56, 2.9,
];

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
  bark: 'STEEL',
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

export const FINAL_CAMPAIGN_STAGE = 10;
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
    radiusPx: 14,
    baseHp: 460,
    hpPerLv: 56,
    baseAtk: 25,
    atkPerLv: 4.0,
    baseDef: 16,
    defPerLv: 1.5,
    moveSpeed: 124,
    attackRangePx: 48,
    attackCooldownSec: 0.95,
    skillName: '방패 충격파',
    skillCooldownSec: 7.0,
    spawnOffset: { dx: 44, dy: -18 },
  },
  sera: {
    id: 'sera',
    name: '세라',
    role: '궁수·저격',
    archetype: 'SNIPER',
    element: 'STEEL',
    assetKey: 'CHAR_SERA',
    colorHex: '#43A047',
    radiusPx: 14,
    baseHp: 280,
    hpPerLv: 32,
    baseAtk: 28,
    atkPerLv: 4.8,
    baseDef: 8,
    defPerLv: 0.8,
    moveSpeed: 136,
    attackRangePx: 245,
    attackCooldownSec: 0.8,
    skillName: '관통 속사',
    skillCooldownSec: 6.0,
    spawnOffset: { dx: -16, dy: -44 },
  },
  zara: {
    id: 'zara',
    name: '자라',
    role: '마법사·광역',
    archetype: 'MAGE',
    element: 'WIND',
    assetKey: 'CHAR_ZARA',
    colorHex: '#8E24AA',
    radiusPx: 14,
    baseHp: 270,
    hpPerLv: 30,
    baseAtk: 27,
    atkPerLv: 4.5,
    baseDef: 8,
    defPerLv: 0.8,
    moveSpeed: 126,
    attackRangePx: 205,
    attackCooldownSec: 1.1,
    skillName: '열사 모래폭풍',
    skillCooldownSec: 8.0,
    spawnOffset: { dx: -34, dy: 32 },
  },
  lili: {
    id: 'lili',
    name: '릴리',
    role: '치유사·버퍼',
    archetype: 'HEALER',
    element: 'OASIS',
    assetKey: 'CHAR_LILI',
    colorHex: '#FDD835',
    radiusPx: 14,
    baseHp: 300,
    hpPerLv: 36,
    baseAtk: 17,
    atkPerLv: 2.8,
    baseDef: 9,
    defPerLv: 1,
    moveSpeed: 132,
    attackRangePx: 210,
    attackCooldownSec: 1.05,
    skillName: '태양빛 치유파',
    skillCooldownSec: 6.5,
    spawnOffset: { dx: -46, dy: -8 },
  },
  harun: {
    id: 'harun',
    name: '하룬',
    role: '대상인·보급',
    archetype: 'UTILITY',
    element: 'SAND',
    assetKey: 'CHAR_HARUN',
    colorHex: '#f59e0b',
    radiusPx: 14,
    baseHp: 340,
    hpPerLv: 42,
    baseAtk: 24,
    atkPerLv: 3.8,
    baseDef: 11,
    defPerLv: 1.1,
    moveSpeed: 130,
    attackRangePx: 170,
    attackCooldownSec: 0.95,
    skillName: '황금 보급·모래지뢰',
    skillCooldownSec: 7.5,
    spawnOffset: { dx: -28, dy: 34 },
  },
  nadia: {
    id: 'nadia',
    name: '나디아',
    role: '암살자·기습',
    archetype: 'ASSASSIN',
    element: 'WIND',
    assetKey: 'CHAR_NADIA',
    colorHex: '#14b8a6',
    radiusPx: 14,
    baseHp: 275,
    hpPerLv: 32,
    baseAtk: 33,
    atkPerLv: 5.4,
    baseDef: 7,
    defPerLv: 0.7,
    moveSpeed: 154,
    attackRangePx: 50,
    attackCooldownSec: 0.65,
    skillName: '질풍 쌍단검 난무',
    skillCooldownSec: 5.5,
    spawnOffset: { dx: 34, dy: 34 },
  },
  aziz: {
    id: 'aziz',
    name: '아지즈',
    role: '결계술사·제어',
    archetype: 'CONTROLLER',
    element: 'OASIS',
    assetKey: 'CHAR_AZIZ',
    colorHex: '#0ea5e9',
    radiusPx: 14,
    baseHp: 310,
    hpPerLv: 38,
    baseAtk: 22,
    atkPerLv: 3.6,
    baseDef: 11,
    defPerLv: 1.1,
    moveSpeed: 128,
    attackRangePx: 205,
    attackCooldownSec: 1.05,
    skillName: '수류 약화 결계',
    skillCooldownSec: 7.2,
    spawnOffset: { dx: -32, dy: -36 },
  },
  bark: {
    id: 'bark',
    name: '바르크',
    role: '철갑·공병',
    archetype: 'BREAKER',
    element: 'STEEL',
    assetKey: 'CHAR_TAREK',
    colorHex: '#64748b',
    radiusPx: 14,
    baseHp: 390,
    hpPerLv: 48,
    baseAtk: 26,
    atkPerLv: 4.4,
    baseDef: 14,
    defPerLv: 1.3,
    moveSpeed: 128,
    attackRangePx: 88,
    attackCooldownSec: 0.9,
    skillName: '철갑 파쇄 해머',
    skillCooldownSec: 6.5,
    spawnOffset: { dx: 38, dy: 24 },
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
  bark: { name: '강철 공병', role: '약탈·파쇄', assetKey: 'ENEMY_RAIDER' },
};

export interface StageEnemyScoutInfo {
  readonly stage: number;
  readonly leaderName: string;
  readonly leaderElement: ElementType;
  readonly coreElements: readonly ElementType[];
  readonly weakElements: readonly ElementType[];
  readonly difficultyMult: number;
  readonly arenaMapId: ArenaMapId;
  readonly linkName: string;
  readonly gimmickDesc: string;
  readonly escortNames: readonly [string, string, string, string];
  readonly squadElements: readonly [ElementType, ElementType, ElementType, ElementType];
  readonly recommendedCounter: ElementType;
  readonly recommendedTurret: WagonTurretType;
  readonly hint: string;
}

export function getCounterAttackerElement(target: ElementType): ElementType {
  for (const el of ELEMENT_ORDER) {
    if (ELEMENT_COUNTER_MAP[el] === target) return el;
  }
  return 'SUN';
}

export function getStageEnemyScout(stage: number): StageEnemyScoutInfo {
  const s = Math.max(1, Math.floor(stage));
  const spec = getStageScenarioSpec(s);
  const leaderElement = spec.coreElements[0] ?? 'SAND';
  const recommendedCounter = spec.weakElements[0] ?? getCounterAttackerElement(leaderElement);
  const coreIcons = spec.coreElements.map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`).join('+');
  const weakIcons = spec.weakElements.map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`).join('·');

  return {
    stage: s,
    leaderName: spec.wagonName,
    leaderElement,
    coreElements: spec.coreElements,
    weakElements: spec.weakElements,
    difficultyMult: spec.difficultyMult,
    arenaMapId: spec.arenaMapId,
    linkName: spec.linkName,
    gimmickDesc: spec.gimmickDesc,
    escortNames: [
      spec.escorts[0].name,
      spec.escorts[1].name,
      spec.escorts[2].name,
      spec.escorts[3].name,
    ],
    squadElements: [
      spec.escorts[0].element,
      spec.escorts[1].element,
      spec.escorts[2].element,
      spec.escorts[3].element,
    ],
    recommendedCounter,
    recommendedTurret: spec.recommendedTurret,
    hint: `코어 [${coreIcons}] 약점 → ${weakIcons}(+38%) · [${spec.linkName}]`,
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

export const COMBAT_TEMPO_SCALE = 0.75;
export const ENEMY_LINK_BREAK_VULN_DURATION_SEC = 6.0;
export const ENEMY_LINK_BREAK_DEF_REDUCTION = 0.25;
export const FORMATION_COMBO_RADIUS_PX = 185;
export const LILI_WAGON_HEAL_EFFICIENCY = 0.25;
export const PROJECTILE_SPEED_SCALE = 0.7;
export const MAX_FIRE_RATE_MULT = 1.45;
export const MAX_MOVE_SPEED_MULT = 1.3;
export const SUPPORT_UNIT_DAMAGE_TAKEN_MULT = 0.7;
export const TURRET_VS_UNIT_DAMAGE_MULT = 0.65;
export const WAGON_FLOAT_TEXT_BATCH_SEC = 0.35;

export const WAGON_TURRET_COMBAT_SPECS: Record<WagonTurretType, WagonTurretCombatSpec> = {
  HARPOON: {
    type: 'HARPOON',
    name: '고대 작살포',
    atk: 44,
    atkPerLv: 7.2,
    cooldownSec: 0.8,
    rangePx: 360,
    projSpeed: Math.round(560 * PROJECTILE_SPEED_SCALE),
    splashRadius: 0,
    armorPen: 0.4,
    blocksOnObstacle: true,
    colorHex: '#facc15',
  },
  LASER: {
    type: 'LASER',
    name: '열선 레이저',
    atk: 23.4,
    atkPerLv: 2.5,
    cooldownSec: 0.45,
    rangePx: 320,
    projSpeed: Math.round(840 * PROJECTILE_SPEED_SCALE),
    splashRadius: 0,
    armorPen: 0.35,
    blocksOnObstacle: true,
    colorHex: '#38bdf8',
  },
  MORTAR: {
    type: 'MORTAR',
    name: '화염 박격포',
    atk: 74,
    atkPerLv: 12.0,
    cooldownSec: 1.35,
    rangePx: 390,
    projSpeed: Math.round(430 * PROJECTILE_SPEED_SCALE),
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

  if (team === 'ENEMY') {
    const idx = Math.max(0, Math.floor(stage) - 1);
    const hpMult =
      idx < ESCORT_HP_MULTS.length
        ? ESCORT_HP_MULTS[idx]
        : ESCORT_HP_MULTS[ESCORT_HP_MULTS.length - 1] + (idx - (ESCORT_HP_MULTS.length - 1)) * 0.65;
    const atkMult =
      idx < ESCORT_ATK_MULTS.length
        ? ESCORT_ATK_MULTS[idx]
        : ESCORT_ATK_MULTS[ESCORT_ATK_MULTS.length - 1] + (idx - (ESCORT_ATK_MULTS.length - 1)) * 0.35;
    return {
      hp: Math.round(spec.baseHp * hpMult),
      atk: Math.round(spec.baseAtk * atkMult),
      def: Math.round(spec.baseDef * atkMult),
    };
  }

  const lv = Math.max(1, Math.floor(level));
  const rawHp = spec.baseHp + (lv - 1) * spec.hpPerLv;
  const rawAtk = spec.baseAtk + (lv - 1) * spec.atkPerLv;
  const rawDef = spec.baseDef + (lv - 1) * spec.defPerLv;

  return {
    hp: Math.round(rawHp),
    atk: Math.round(rawAtk),
    def: Math.round(rawDef),
  };
}

export function getEnemyTurretAtkScale(stage: number): number {
  const safeStage = Math.max(1, Math.floor(stage));
  return 0.78 + (safeStage - 1) * 0.038;
}

// =========================================================================
// v3.5 3-Tier Wu Xing Synergy & Enemy Counter-Synergy Master Data
// =========================================================================

export type SynergyTierKind = 'SOLO' | 'PAIR' | 'FORMATION';

export interface SoloResonanceSpec {
  readonly id: string;
  readonly charId: CharacterId;
  readonly element: ElementType;
  readonly name: string;
  readonly conditionType: 'TURRET_MATCH' | 'TERRAIN_WATER' | 'TERRAIN_OBJECTIVE';
  readonly requiredTurret?: WagonTurretType;
  readonly conditionDesc: string;
  readonly effectDesc: string;
  readonly critBonus?: number;
  readonly dmgReduction?: number;
  readonly atkBonusMult?: number;
  readonly healBonusMult?: number;
}

export const SOLO_RESONANCE_SPECS: Record<CharacterId, SoloResonanceSpec> = {
  kasim: {
    id: 'SOLO_KASIM_SUN',
    charId: 'kasim',
    element: 'SUN',
    name: '[태양 과충전]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'LASER',
    conditionDesc: '열선 레이저 포탑 장착 시',
    effectDesc: '마차 주포 ATK +15%',
    atkBonusMult: 1.15,
  },
  tarek: {
    id: 'SOLO_TAREK_SAND',
    charId: 'tarek',
    element: 'SAND',
    name: '[대지 요새 공명]',
    conditionType: 'TERRAIN_OBJECTIVE',
    requiredTurret: 'MORTAR',
    conditionDesc: '화염 박격포 장착 또는 중앙 제단 반경 진입 시',
    effectDesc: '받는 피해 감소 +20%',
    dmgReduction: 0.2,
  },
  sera: {
    id: 'SOLO_SERA_STEEL',
    charId: 'sera',
    element: 'STEEL',
    name: '[강철 관통 공명]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'HARPOON',
    conditionDesc: '고대 작살포 장착 시',
    effectDesc: '관통 사격 치명타율·피해 +25%',
    critBonus: 0.25,
  },
  zara: {
    id: 'SOLO_ZARA_WIND',
    charId: 'zara',
    element: 'WIND',
    name: '[열풍 증폭]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'LASER',
    conditionDesc: '열선 레이저 장착 시',
    effectDesc: '모래폭풍 스킬 피해 +15%',
    atkBonusMult: 1.15,
  },
  lili: {
    id: 'SOLO_LILI_OASIS',
    charId: 'lili',
    element: 'OASIS',
    name: '[샘물 축복]',
    conditionType: 'TERRAIN_WATER',
    conditionDesc: '오아시스 물길 위 또는 중앙 제단 점령 시',
    effectDesc: '아군 치유량 +20%',
    healBonusMult: 1.2,
  },
  harun: {
    id: 'SOLO_HARUN_SAND',
    charId: 'harun',
    element: 'SAND',
    name: '[화약 보급]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'MORTAR',
    conditionDesc: '화염 박격포 장착 시',
    effectDesc: '지뢰·폭탄 폭발 반경 +15%',
    atkBonusMult: 1.15,
  },
  nadia: {
    id: 'SOLO_NADIA_WIND',
    charId: 'nadia',
    element: 'WIND',
    name: '[질풍 암습]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'HARPOON',
    conditionDesc: '고대 작살포 장착 시',
    effectDesc: '암습 치명타 피해 +20%',
    critBonus: 0.2,
  },
  aziz: {
    id: 'SOLO_AZIZ_OASIS',
    charId: 'aziz',
    element: 'OASIS',
    name: '[수류 결계]',
    conditionType: 'TERRAIN_WATER',
    conditionDesc: '오아시스 물길 위 또는 중앙 제단 점령 시',
    effectDesc: '결계 지속시간 +25%',
    atkBonusMult: 1.15,
  },
  bark: {
    id: 'SOLO_BARK_STEEL',
    charId: 'bark',
    element: 'STEEL',
    name: '[철갑 파쇄 공명]',
    conditionType: 'TURRET_MATCH',
    requiredTurret: 'HARPOON',
    conditionDesc: '고대 작살포 장착 시',
    effectDesc: '파쇄 해머 방어 관통 +25% · 공격력 +12%',
    atkBonusMult: 1.12,
  },
};

export interface PairLinkSkillSpec {
  readonly id: ElementPairId;
  readonly name: string;
  readonly elementA: ElementType;
  readonly elementB: ElementType;
  readonly triggerRangePx: number;
  readonly cooldownSec: number;
  readonly beamDurationSec: number;
  readonly effectDesc: string;
  readonly colorHex: string;
}

export const PAIR_LINK_SKILL_SPECS: readonly PairLinkSkillSpec[] = [
  {
    id: 'WIND_SUN',
    name: '화염 돌풍',
    elementA: 'WIND',
    elementB: 'SUN',
    triggerRangePx: 240,
    cooldownSec: 6.5,
    beamDurationSec: 0.8,
    effectDesc: '폭풍·태양 240px 내 생존 시 화염 관통 포격 발사',
    colorHex: '#fb923c',
  },
  {
    id: 'SUN_SAND',
    name: '태양 대지',
    elementA: 'SUN',
    elementB: 'SAND',
    triggerRangePx: 240,
    cooldownSec: 6.5,
    beamDurationSec: 0.8,
    effectDesc: '태양·모래 240px 내 생존 시 마차 보호막 +75 전개',
    colorHex: '#f59e0b',
  },
  {
    id: 'SAND_STEEL',
    name: '모래 강철',
    elementA: 'SAND',
    elementB: 'STEEL',
    triggerRangePx: 240,
    cooldownSec: 6.5,
    beamDurationSec: 0.8,
    effectDesc: '모래·강철 240px 내 생존 시 방어 관통 화살(+45%) 지원 사격',
    colorHex: '#eab308',
  },
  {
    id: 'STEEL_OASIS',
    name: '강철 오아시스',
    elementA: 'STEEL',
    elementB: 'OASIS',
    triggerRangePx: 240,
    cooldownSec: 6.5,
    beamDurationSec: 0.8,
    effectDesc: '강철·오아시스 240px 내 생존 시 광역 치유(+55) 및 보호막 전개',
    colorHex: '#38bdf8',
  },
  {
    id: 'OASIS_WIND',
    name: '물결 폭풍',
    elementA: 'OASIS',
    elementB: 'WIND',
    triggerRangePx: 240,
    cooldownSec: 6.5,
    beamDurationSec: 0.8,
    effectDesc: '오아시스·폭풍 240px 내 생존 시 관통 속성 파동 발사',
    colorHex: '#2dd4bf',
  },
];

export interface FormationComboSpec {
  readonly id: 'SOLAR_WUXING_ARRAY';
  readonly name: string;
  readonly minElements: number;
  readonly durationSec: number;
  readonly allyAtkSpeedMult: number;
  readonly enemyDefReduction: number;
  readonly desc: string;
}

export const FORMATION_COMBO_SPEC: FormationComboSpec = {
  id: 'SOLAR_WUXING_ARRAY',
  name: '원소 총공격',
  minElements: 3,
  durationSec: 5.0,
  allyAtkSpeedMult: 1.3,
  enemyDefReduction: 0.25,
  desc: '5초간 마차 주변 원소 결계 전개 · 아군 전원 공격속도 +30% · 적군 방어력 -25%',
};

export interface EnemyStageSynergySpec {
  readonly scenarioLevel: number;
  readonly wagonName: string;
  readonly coreElement: ElementType;
  readonly coreElements: readonly ElementType[];
  readonly weakElements: readonly ElementType[];
  readonly coreLabel: string;
  readonly counterElement: ElementType;
  readonly counterTurret: WagonTurretType;
  readonly coreSupportSlotIdx: number;
  readonly coreSupportLabel: string;
  readonly linkName: string;
  readonly linkBreakKillsRequired: number;
  readonly wagonDmgReduction: number;
  readonly wagonAtkBonusMult: number;
  readonly critChanceBonus: number;
  readonly critDmgMult: number;
  readonly fireRateMult: number;
  readonly armorPenBonus: number;
  readonly moveSpeedMult: number;
}

export const ELEMENT_CORE_LABEL_MAP: Record<ElementType, string> = {
  SUN: '태양 코어',
  SAND: '모래 코어',
  STEEL: '강철 코어',
  OASIS: '오아시스 코어',
  WIND: '폭풍 코어',
};

export function getEnemyStageSynergySpec(
  _mapId: ArenaMapId,
  stage = 1
): EnemyStageSynergySpec {
  const safeStage = Math.max(1, Math.floor(stage));
  const spec = getStageScenarioSpec(safeStage);
  const coreElement = spec.coreElements[0] ?? 'SAND';
  const coreLabel =
    spec.coreElements.length > 1
      ? spec.coreElements.map((el) => ELEMENT_META[el].name).join('+') + ' 복합 코어'
      : ELEMENT_CORE_LABEL_MAP[coreElement];
  const counterElement = spec.weakElements[0] ?? getCounterAttackerElement(coreElement);
  const coreEscort = spec.escorts[spec.coreSupportSlotIdx] ?? spec.escorts[0];

  return {
    scenarioLevel: spec.level,
    wagonName: spec.wagonName,
    coreElement,
    coreElements: spec.coreElements,
    weakElements: spec.weakElements,
    coreLabel,
    counterElement,
    counterTurret: spec.recommendedTurret,
    coreSupportSlotIdx: spec.coreSupportSlotIdx,
    coreSupportLabel: coreEscort.name,
    linkName: spec.linkName,
    linkBreakKillsRequired: spec.linkBreakKillsRequired,
    wagonDmgReduction: spec.wagonDmgReduction,
    wagonAtkBonusMult: spec.wagonAtkBonusMult,
    critChanceBonus: spec.critChanceBonus ?? 0,
    critDmgMult: spec.critDmgMult ?? 1.5,
    fireRateMult: spec.fireRateMult ?? 1.0,
    armorPenBonus: spec.armorPenBonus ?? 0,
    moveSpeedMult: spec.moveSpeedMult ?? 1.0,
  };
}

export interface HeroSynergyCodexDetail {
  readonly charId: CharacterId;
  readonly charName: string;
  readonly element: ElementType;
  readonly solo: SoloResonanceSpec;
  readonly soloFulfilled: boolean;
  readonly pairs: readonly {
    readonly spec: PairLinkSkillSpec;
    readonly fulfilled: boolean;
    readonly partnerNames: readonly string[];
  }[];
  readonly formation: FormationComboSpec;
  readonly formationFulfilled: boolean;
  readonly strongAgainst: ElementType;
  readonly weakAgainst: ElementType;
}

export function getHeroSynergyCodexDetail(
  charId: CharacterId,
  activeSquadIds: readonly SupportCharacterId[],
  equippedTurret: WagonTurretType
): HeroSynergyCodexDetail {
  const element = CHARACTER_ELEMENT_MAP[charId];
  const present = new Set<ElementType>(['SUN']);
  for (let i = 0; i < activeSquadIds.length; i++) {
    present.add(CHARACTER_ELEMENT_MAP[activeSquadIds[i]]);
  }

  const heroDeployed = charId === 'kasim' || activeSquadIds.includes(charId);
  const solo = SOLO_RESONANCE_SPECS[charId];
  const soloFulfilled =
    heroDeployed &&
    (solo.conditionType === 'TURRET_MATCH'
      ? solo.requiredTurret === equippedTurret
      : solo.conditionType === 'TERRAIN_OBJECTIVE'
        ? solo.requiredTurret === equippedTurret
        : true);

  const heroName = (id: CharacterId): string =>
    id === 'kasim' ? '카심' : SUPPORT_UNIT_SPECS[id].name;

  const deployedChars: CharacterId[] = ['kasim', ...activeSquadIds];
  const pairs = PAIR_LINK_SKILL_SPECS.filter(
    (p) => p.elementA === element || p.elementB === element
  ).map((spec) => {
    const partnerEl = spec.elementA === element ? spec.elementB : spec.elementA;
    const partners = deployedChars.filter((id) => CHARACTER_ELEMENT_MAP[id] === partnerEl);
    return {
      spec,
      fulfilled: heroDeployed && present.has(spec.elementA) && present.has(spec.elementB),
      partnerNames: partners.map(heroName),
    };
  });

  const strongAgainst = ELEMENT_COUNTER_MAP[element];
  let weakAgainst: ElementType = 'SUN';
  for (const cand of ELEMENT_ORDER) {
    if (ELEMENT_COUNTER_MAP[cand] === element) {
      weakAgainst = cand;
      break;
    }
  }

  return {
    charId,
    charName: heroName(charId),
    element,
    solo,
    soloFulfilled,
    pairs,
    formation: FORMATION_COMBO_SPEC,
    formationFulfilled: present.size >= FORMATION_COMBO_SPEC.minElements,
    strongAgainst,
    weakAgainst,
  };
}

export interface SquadRadarMetrics {
  readonly atk: number;
  readonly def: number;
  readonly spd: number;
  readonly sup: number;
  readonly syn: number;
}

/**
 * Single Source of Truth 5-axis radar telemetry for Formation & Hero swap preview.
 */
export function computeSquadRadarMetrics(
  activeSquadIds: readonly SupportCharacterId[],
  options?: {
    readonly squadGear?: Partial<Record<CharacterId, { readonly level: number }>>;
    readonly armorLv?: number;
    readonly engineLv?: number;
    readonly turretLv?: number;
    readonly equippedTurret?: WagonTurretType;
  }
): SquadRadarMetrics {
  const present = new Set<ElementType>(['SUN']);
  let atkSum = 0;
  let defSum = 0;
  let spdSum = 0;
  let supScore = 24;
  let soloMatches = 0;
  const turret = options?.equippedTurret ?? 'HARPOON';
  const turretLv = Math.max(1, options?.turretLv ?? 1);
  const armorLv = Math.max(1, options?.armorLv ?? 1);
  const engineLv = Math.max(1, options?.engineLv ?? 1);

  if (SOLO_RESONANCE_SPECS.kasim.requiredTurret === turret) {
    soloMatches += 1;
  }

  for (let i = 0; i < activeSquadIds.length; i++) {
    const id = activeSquadIds[i];
    const spec = SUPPORT_UNIT_SPECS[id];
    const lv = Math.max(1, options?.squadGear?.[id]?.level ?? 1);
    const stats = computeSupportStats(id, lv, 'PLAYER', 1);
    present.add(spec.element);

    atkSum += stats.atk * (spec.archetype === 'ASSASSIN' || spec.archetype === 'SNIPER' ? 1.12 : 1.0);
    defSum += stats.hp * 0.085 + stats.def * 1.45;
    spdSum += spec.moveSpeed;

    if (spec.archetype === 'HEALER') supScore += 28;
    else if (spec.archetype === 'CONTROLLER') supScore += 22;
    else if (spec.archetype === 'UTILITY') supScore += 18;
    else if (spec.archetype === 'TANK') supScore += 12;
    else if (spec.archetype === 'BREAKER') supScore += 10;
    else supScore += 4;

    if (SOLO_RESONANCE_SPECS[id]?.requiredTurret === turret) {
      soloMatches += 1;
    } else if (SOLO_RESONANCE_SPECS[id]?.conditionType === 'TERRAIN_WATER') {
      soloMatches += 0.5;
    }
  }

  const count = Math.max(1, activeSquadIds.length);
  const avgSpd = spdSum / count;
  const clampMetric = (v: number): number => Math.max(14, Math.min(100, Math.round(v)));

  const atk = clampMetric(((atkSum + turretLv * 7) / 145) * 100);
  const def = clampMetric(((defSum + armorLv * 8) / 215) * 100);
  const spd = clampMetric(((avgSpd - 112 + engineLv * 1.6) / 38) * 100);
  const sup = clampMetric(supScore);
  const syn = clampMetric(present.size * 17 + soloMatches * 7);

  return { atk, def, spd, sup, syn };
}

// =========================================================================
// v6.0 Scenario Recovery, Comrade Rescue Milestones & Kasim Briefing SSOT
// =========================================================================

export interface ScenarioRecoveryMilestone {
  readonly clearStage: number;
  readonly requiredHighestUnlocked: number;
  readonly shortBadge: string;
  readonly title: string;
  readonly rescuedHeroes: readonly SupportCharacterId[];
  readonly unlockedTurrets: readonly WagonTurretType[];
  readonly unlockSupplyTent?: boolean;
  readonly unlockPromotion?: boolean;
  readonly rewardLabels: readonly string[];
}

export const SCENARIO_RECOVERY_MILESTONES: readonly ScenarioRecoveryMilestone[] = [
  {
    clearStage: 1,
    requiredHighestUnlocked: 2,
    shortBadge: '+하룬·보급소',
    title: '제1관문 돌파 보상',
    rescuedHeroes: ['harun'],
    unlockedTurrets: [],
    unlockSupplyTent: true,
    rewardLabels: ['⛰ 하룬 구출 합류', '⛺ 자파르 보급소 개방'],
  },
  {
    clearStage: 2,
    requiredHighestUnlocked: 3,
    shortBadge: '+박격포·바르크',
    title: '제2관문 돌파 보상',
    rescuedHeroes: ['bark'],
    unlockedTurrets: ['MORTAR'],
    rewardLabels: ['⛰ 화염 박격포 복구', '⚔ 바르크 구출 합류'],
  },
  {
    clearStage: 3,
    requiredHighestUnlocked: 4,
    shortBadge: '+아지즈·승급',
    title: '제3관문 돌파 보상',
    rescuedHeroes: ['aziz'],
    unlockedTurrets: [],
    unlockPromotion: true,
    rewardLabels: ['💧 아지즈 구출 합류', '★ 대원 승급 개방'],
  },
  {
    clearStage: 4,
    requiredHighestUnlocked: 5,
    shortBadge: '+레이저·나디아',
    title: '제4관문 돌파 보상',
    rescuedHeroes: ['nadia'],
    unlockedTurrets: ['LASER'],
    rewardLabels: ['☀ 열선 레이저 복구', '🌪 나디아 구출 합류'],
  },
];

export function getGateMilestonePreview(stage: number): ScenarioRecoveryMilestone | null {
  const s = Math.max(1, Math.floor(stage));
  return SCENARIO_RECOVERY_MILESTONES.find((m) => m.clearStage === s) ?? null;
}

export function getMercenaryUnlockGate(charId: SupportCharacterId): number {
  for (const m of SCENARIO_RECOVERY_MILESTONES) {
    if (m.rescuedHeroes.includes(charId)) return m.clearStage;
  }
  return 0;
}

export function getTurretUnlockGate(turret: WagonTurretType): number {
  for (const m of SCENARIO_RECOVERY_MILESTONES) {
    if (m.unlockedTurrets.includes(turret)) return m.clearStage;
  }
  return 0;
}

export function isSupplyTentUnlocked(highestUnlockedStage: number): boolean {
  return Math.max(1, Math.floor(highestUnlockedStage)) >= 2;
}

export function isHeroPromotionUnlocked(highestUnlockedStage: number): boolean {
  return Math.max(1, Math.floor(highestUnlockedStage)) >= 4;
}

export function getNewlyUnlockedMilestoneLabels(
  prevHighestUnlocked: number,
  nextHighestUnlocked: number
): string[] {
  const labels: string[] = [];
  for (const m of SCENARIO_RECOVERY_MILESTONES) {
    if (prevHighestUnlocked < m.requiredHighestUnlocked && nextHighestUnlocked >= m.requiredHighestUnlocked) {
      labels.push(...m.rewardLabels);
    }
  }
  return labels;
}

export function getKasimCampBriefing(
  stage: number,
  activeSquadIds: readonly SupportCharacterId[],
  equippedTurret: WagonTurretType
): string {
  const s = Math.max(1, Math.min(FINAL_CAMPAIGN_STAGE, Math.floor(stage)));
  const scout = getStageEnemyScout(s);
  const weakEl = scout.weakElements[0] ?? 'WIND';
  const weakMeta = ELEMENT_META[weakEl];
  const coreNames = scout.coreElements
    .map((el) => `${ELEMENT_META[el].icon}${ELEMENT_META[el].name}`)
    .join('+');

  const hasCounterHero = activeSquadIds.some((id) =>
    scout.weakElements.includes(CHARACTER_ELEMENT_MAP[id])
  );
  const turretEl = TURRET_ELEMENT_MAP[equippedTurret];
  const hasCounterTurret = scout.weakElements.includes(turretEl);

  if (hasCounterHero && hasCounterTurret) {
    return `제${s}관문 [${coreNames}] 마차 대비 완료! 약점(${weakMeta.icon}${weakMeta.name} +38%) 준비 끝, 출격하세요.`;
  }
  if (hasCounterHero) {
    return `제${s}관문 [${coreNames}] 적 출현! ${weakMeta.icon}${weakMeta.name} 대원 배치됨 · 포탑을 점검해보세요.`;
  }
  return `제${s}관문 [${coreNames}] 마차 출현! 약점인 ${weakMeta.icon}${weakMeta.name}(+38%) 대원을 호위 진형에 넣어보세요.`;
}

export const ACT_TITLE_MAP: Record<EnemyScenarioAct, string> = {
  ACT1: '1부 각성의 사막',
  ACT2: '2부 열사의 격돌',
  ACT3: '3부 오행의 심판',
};
