import type { AssetKey } from './masterData';
import type { WagonTurretType } from './saveStore';

export type CharacterId = 'kasim' | 'tarek' | 'sera' | 'zara' | 'lili';
export type SupportCharacterId = 'tarek' | 'sera' | 'zara' | 'lili';
export type TeamSide = 'PLAYER' | 'ENEMY';
export type RoleArchetype = 'TANK' | 'SNIPER' | 'MAGE' | 'HEALER';

export const SUPPORT_ORDER: readonly SupportCharacterId[] = ['tarek', 'sera', 'zara', 'lili'];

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
};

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
