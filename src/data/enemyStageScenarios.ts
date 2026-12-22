import type { ArenaMapId } from './arenaMapData';
import type { ElementType, RoleArchetype } from './rosterSynergyData';
import type { WagonTurretType } from './saveStore';

export type EnemyScenarioAct = 'ACT1' | 'ACT2' | 'ACT3';
export type EnemyLinkTierKind = 'SOLO' | 'PAIR' | 'TRIO' | 'QUAD' | 'PENTA';

export type EnemyGimmickKind =
  | 'APOPHIS_REMNANT'
  | 'CANYON_DASH'
  | 'OASIS_REGEN'
  | 'SOLAR_OVERHEAT'
  | 'SCORPION_FRONT_ARMOR'
  | 'TWIN_STORM_FORTRESS'
  | 'MIRAGE_ROYAL_SHIELD'
  | 'ABYSS_EARTHQUAKE_COMBO'
  | 'TEMPLE_ROTATION_GUARD'
  | 'PRIMORDIAL_APOPHIS_OVERLORD';

export interface EnemyEscortSpec {
  readonly name: string;
  readonly role: string;
  readonly archetype: RoleArchetype;
  readonly element: ElementType;
}

export interface EnemyStageScenarioSpec {
  readonly level: number;
  readonly act: EnemyScenarioAct;
  readonly actTitle: string;
  readonly wagonName: string;
  readonly difficultyMult: number;
  readonly arenaMapId: ArenaMapId;
  readonly coreElements: readonly ElementType[];
  readonly weakElements: readonly ElementType[];
  readonly primaryTurret: WagonTurretType;
  readonly secondaryTurret?: WagonTurretType;
  readonly rotatesTurrets?: boolean;
  readonly rotatesCoreBelowHalfHp?: boolean;
  readonly recommendedTurret: WagonTurretType;
  readonly linkTier: EnemyLinkTierKind;
  readonly linkName: string;
  readonly coreSupportSlotIdx: number;
  readonly linkBreakKillsRequired: number;
  readonly wagonDmgReduction: number;
  readonly wagonAtkBonusMult: number;
  readonly critChanceBonus?: number;
  readonly critDmgMult?: number;
  readonly fireRateMult?: number;
  readonly armorPenBonus?: number;
  readonly moveSpeedMult?: number;
  readonly linkDesc: string;
  readonly gimmickKind: EnemyGimmickKind;
  readonly gimmickDesc: string;
  readonly escorts: readonly [EnemyEscortSpec, EnemyEscortSpec, EnemyEscortSpec, EnemyEscortSpec];
}

export const ENDGAME_BASE_WAGON_HP = 2460;
export const ENDGAME_BASE_WAGON_DEF = 16;
export const ENDGAME_BASE_TURRET_SCALE = 0.72;
export const ENDGAME_BASE_UNIT_HP_MULT = 0.85;
export const ENDGAME_BASE_UNIT_ATK_MULT = 0.72;

export const ELEMENT_COUNTER_MAP_LOCAL: Record<ElementType, ElementType> = {
  SUN: 'STEEL',
  STEEL: 'WIND',
  WIND: 'SAND',
  SAND: 'OASIS',
  OASIS: 'SUN',
};

export const STAGE_SPECS: readonly EnemyStageScenarioSpec[] = [
  {
    level: 1,
    act: 'ACT1',
    actTitle: '1부: 각성의 사막',
    wagonName: '아포피스 잔재 마차',
    difficultyMult: 1.0,
    arenaMapId: 'ARENA_OASIS',
    coreElements: ['SAND'],
    weakElements: ['WIND'],
    primaryTurret: 'MORTAR',
    recommendedTurret: 'HARPOON',
    linkTier: 'SOLO',
    linkName: '사막 외피',
    coreSupportSlotIdx: 0,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.1,
    wagonAtkBonusMult: 1.05,
    linkDesc: '모래 방패병 생존 시 유사 지대 위 방어력 +20%, 체력 50% 도달 시 모래 충격파 방출',
    gimmickKind: 'APOPHIS_REMNANT',
    gimmickDesc: '유사 위 DEF +20% · HP 50% 이하 모래 충격파 넉백',
    escorts: [
      { name: '모래 방패병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '모래 방패병 II', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '모래 도적단 사수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '신전 주술사', role: '태양·지원', archetype: 'HEALER', element: 'SUN' },
    ],
  },
  {
    level: 2,
    act: 'ACT1',
    actTitle: '1부: 각성의 사막',
    wagonName: '붉은 협곡 약탈 기함',
    difficultyMult: 2.2,
    arenaMapId: 'ARENA_CANYON',
    coreElements: ['WIND'],
    weakElements: ['STEEL'],
    primaryTurret: 'HARPOON',
    recommendedTurret: 'HARPOON',
    linkTier: 'PAIR',
    linkName: '질풍 돌격',
    coreSupportSlotIdx: 0,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.12,
    wagonAtkBonusMult: 1.42,
    fireRateMult: 1.18,
    moveSpeedMult: 1.18,
    linkDesc: '폭풍 호위대 생존 시 이동·공격속도 +18%, 10초마다 전방 돌진 및 경직',
    gimmickKind: 'CANYON_DASH',
    gimmickDesc: '고속 작살 연사 · 10초마다 전방 돌진 경로 경직',
    escorts: [
      { name: '협곡 바람칼날', role: '폭풍·암살', archetype: 'MAGE', element: 'WIND' },
      { name: '협곡 바람칼날 II', role: '폭풍·암살', archetype: 'MAGE', element: 'WIND' },
      { name: '협곡 바위수호병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '약탈 강철궁수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
    ],
  },
  {
    level: 3,
    act: 'ACT1',
    actTitle: '1부: 각성의 사막',
    wagonName: '신기루 오아시스 수송함',
    difficultyMult: 2.65,
    arenaMapId: 'ARENA_OASIS',
    coreElements: ['OASIS'],
    weakElements: ['SAND'],
    primaryTurret: 'HARPOON',
    recommendedTurret: 'MORTAR',
    linkTier: 'PAIR',
    linkName: '수류 재생',
    coreSupportSlotIdx: 3,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.14,
    wagonAtkBonusMult: 1.48,
    linkDesc: '오아시스 치유사 생존 시 6초마다 최대 HP 5% 광역 회복 (모래 속성 피격 시 차단)',
    gimmickKind: 'OASIS_REGEN',
    gimmickDesc: '물길 가속·냉각 둔화 -30% · 6초마다 5% 광역 재생',
    escorts: [
      { name: '수로 방패병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '신기루 결계술사', role: '오아시스·제어', archetype: 'SNIPER', element: 'OASIS' },
      { name: '오아시스 물결치유사 II', role: '오아시스·치유', archetype: 'MAGE', element: 'OASIS' },
      { name: '오아시스 물결치유사', role: '오아시스·치유', archetype: 'HEALER', element: 'OASIS' },
    ],
  },
  {
    level: 4,
    act: 'ACT2',
    actTitle: '2부: 열사의 격돌',
    wagonName: '태양열 공성 화염차',
    difficultyMult: 3.45,
    arenaMapId: 'ARENA_CANYON',
    coreElements: ['SUN'],
    weakElements: ['OASIS'],
    primaryTurret: 'LASER',
    recommendedTurret: 'MORTAR',
    linkTier: 'PAIR',
    linkName: '열선 과열',
    coreSupportSlotIdx: 2,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.16,
    wagonAtkBonusMult: 1.5,
    linkDesc: '태양 화염술사 생존 시 관통 열선 폭·피해량 +25%, 8초마다 3초 화상 도트 빔 발사',
    gimmickKind: 'SOLAR_OVERHEAT',
    gimmickDesc: '8초마다 관통 열선 + 3초 화상 중첩 (오아시스로 진압)',
    escorts: [
      { name: '흑요석 방패병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '사막 폭풍척후병', role: '폭풍·기동', archetype: 'SNIPER', element: 'WIND' },
      { name: '태양 화염술사', role: '태양·마법', archetype: 'MAGE', element: 'SUN' },
      { name: '태양 화염술사 II', role: '태양·마법', archetype: 'HEALER', element: 'SUN' },
    ],
  },
  {
    level: 5,
    act: 'ACT2',
    actTitle: '2부: 열사의 격돌',
    wagonName: '철갑 전갈 중장갑차',
    difficultyMult: 4.15,
    arenaMapId: 'ARENA_TEMPLE',
    coreElements: ['STEEL'],
    weakElements: ['SUN'],
    primaryTurret: 'HARPOON',
    recommendedTurret: 'LASER',
    linkTier: 'PAIR',
    linkName: '사철 장갑',
    coreSupportSlotIdx: 0,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.18,
    wagonAtkBonusMult: 1.42,
    armorPenBonus: 0.25,
    linkDesc: '강철·모래 호위대 생존 시 방어 관통 +25% 및 정면 120° 피해 40% 경감·근접 반사',
    gimmickKind: 'SCORPION_FRONT_ARMOR',
    gimmickDesc: '전면 120° 피해 40% 경감 + 근접 반사 (후방·측면 타격)',
    escorts: [
      { name: '철갑 중보병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '강철 저격수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '강철 전갈기사', role: '강철·근접', archetype: 'MAGE', element: 'STEEL' },
      { name: '강철 전갈기사 II', role: '강철·근접', archetype: 'HEALER', element: 'STEEL' },
    ],
  },
  {
    level: 6,
    act: 'ACT2',
    actTitle: '2부: 열사의 격돌',
    wagonName: '쌍두 모래폭풍 요새',
    difficultyMult: 4.95,
    arenaMapId: 'ARENA_OASIS',
    coreElements: ['WIND', 'SUN'],
    weakElements: ['STEEL', 'OASIS'],
    primaryTurret: 'MORTAR',
    secondaryTurret: 'HARPOON',
    recommendedTurret: 'HARPOON',
    linkTier: 'PAIR',
    linkName: '화염 돌풍',
    coreSupportSlotIdx: 2,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.18,
    wagonAtkBonusMult: 0.85,
    critChanceBonus: 0.15,
    fireRateMult: 1.18,
    linkDesc: '폭풍(木)+태양(火) 복합 상생: 치명타 +15%, 포탑 연사속도 +18% (태양 포격술사 처치 시 해제)',
    gimmickKind: 'TWIN_STORM_FORTRESS',
    gimmickDesc: '화염 박격포+폭풍 회오리 이중 포탑 · 중앙 점령 시 회오리 생성',
    escorts: [
      { name: '모래 방벽병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '폭풍 암살자', role: '폭풍·암살', archetype: 'SNIPER', element: 'WIND' },
      { name: '태양 포격술사', role: '태양·광역', archetype: 'MAGE', element: 'SUN' },
      { name: '오아시스 수호사', role: '오아시스·치유', archetype: 'HEALER', element: 'OASIS' },
    ],
  },
  {
    level: 7,
    act: 'ACT3',
    actTitle: '3부: 오행의 심판',
    wagonName: '황금 신기루 왕실 마차',
    difficultyMult: 6.45,
    arenaMapId: 'ARENA_OASIS',
    coreElements: ['STEEL', 'OASIS'],
    weakElements: ['SUN', 'SAND'],
    primaryTurret: 'LASER',
    recommendedTurret: 'MORTAR',
    linkTier: 'PAIR',
    linkName: '강철 오아시스',
    coreSupportSlotIdx: 2,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.2,
    wagonAtkBonusMult: 1.66,
    critDmgMult: 1.55,
    fireRateMult: 1.15,
    linkDesc: '강철(金)+오아시스(水) 복합 상생: 치명타 피해 1.55×, 쿨타임 -15%, 15초마다 12% 보호막',
    gimmickKind: 'MIRAGE_ROYAL_SHIELD',
    gimmickDesc: '15초마다 HP 12% 보호막(ATK +20%) · 모래/태양 상극 2배 파쇄',
    escorts: [
      { name: '왕실 수호기사', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '황금 강철사수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '신기루 왕의 환영', role: '오아시스·마법', archetype: 'MAGE', element: 'OASIS' },
      { name: '황금 강철사수 II', role: '강철·원거리', archetype: 'HEALER', element: 'STEEL' },
    ],
  },
  {
    level: 8,
    act: 'ACT3',
    actTitle: '3부: 오행의 심판',
    wagonName: '심연의 열토 파쇄차',
    difficultyMult: 6.6,
    arenaMapId: 'ARENA_CANYON',
    coreElements: ['SUN', 'SAND'],
    weakElements: ['OASIS', 'WIND'],
    primaryTurret: 'MORTAR',
    recommendedTurret: 'MORTAR',
    linkTier: 'TRIO',
    linkName: '태양 대지 + 모래 강철',
    coreSupportSlotIdx: 3,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.22,
    wagonAtkBonusMult: 0.74,
    armorPenBonus: 0.25,
    linkDesc: '태양→모래→강철 3원소 연쇄 상생: 12초마다 전방 지진(1.2s 기절) 후 용암 박격포 집중 포격',
    gimmickKind: 'ABYSS_EARTHQUAKE_COMBO',
    gimmickDesc: '12초마다 직선 지진 기절(1.2s) 후 용암 박격포 집중 투하',
    escorts: [
      { name: '용암 거인병', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '협곡 저격수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '강철 공성병', role: '강철·근접', archetype: 'MAGE', element: 'STEEL' },
      { name: '태양 화염사제', role: '태양·지원', archetype: 'HEALER', element: 'SUN' },
    ],
  },
  {
    level: 9,
    act: 'ACT3',
    actTitle: '3부: 오행의 심판',
    wagonName: '고대 태양신전 근위 기함',
    difficultyMult: 8.1,
    arenaMapId: 'ARENA_TEMPLE',
    coreElements: ['SUN', 'SAND', 'STEEL', 'OASIS'],
    weakElements: ['OASIS', 'WIND', 'SUN', 'SAND'],
    primaryTurret: 'HARPOON',
    rotatesTurrets: true,
    rotatesCoreBelowHalfHp: true,
    recommendedTurret: 'LASER',
    linkTier: 'QUAD',
    linkName: '4원소 순환진 · 근위 결계',
    coreSupportSlotIdx: 2,
    linkBreakKillsRequired: 1,
    wagonDmgReduction: 0.24,
    wagonAtkBonusMult: 0.96,
    critChanceBonus: 0.15,
    fireRateMult: 1.2,
    linkDesc: '체력 50% 이하 진입 시 15초마다 코어 속성 시계방향 로테이션 + 3종 포탑 순환 스위칭',
    gimmickKind: 'TEMPLE_ROTATION_GUARD',
    gimmickDesc: '3종 포탑 순환 · HP 50% 이하 15초마다 4원소 코어 로테이션',
    escorts: [
      { name: '모래 석상수호자', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '강철 신전궁수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '태양 근위대장', role: '태양·근접', archetype: 'MAGE', element: 'SUN' },
      { name: '오아시스 대신관', role: '오아시스·치유', archetype: 'HEALER', element: 'OASIS' },
    ],
  },
  {
    level: 10,
    act: 'ACT3',
    actTitle: '3부: 오행의 심판 · 최종 보스',
    wagonName: '태초의 아포피스 오행 패왕차',
    difficultyMult: 11.6,
    arenaMapId: 'ARENA_TEMPLE',
    coreElements: ['WIND', 'SUN', 'SAND', 'STEEL', 'OASIS'],
    weakElements: ['STEEL', 'OASIS', 'WIND', 'SUN', 'SAND'],
    primaryTurret: 'LASER',
    secondaryTurret: 'MORTAR',
    recommendedTurret: 'LASER',
    linkTier: 'PENTA',
    linkName: '5인 완전 [원소 총공격]',
    coreSupportSlotIdx: 0,
    linkBreakKillsRequired: 2,
    wagonDmgReduction: 0.15,
    wagonAtkBonusMult: 1.44,
    critChanceBonus: 0.18,
    fireRateMult: 1.22,
    armorPenBonus: 0.25,
    linkDesc: '1페이즈: 5원소 [원소 총공격](ATK+25%/DR+15%, 호위 2인 처치 시 붕괴) · 2페이즈(<50%): 제단+[원소 총공격] 맞발동 시 5초 코어 노출(+50%)',
    gimmickKind: 'PRIMORDIAL_APOPHIS_OVERLORD',
    gimmickDesc: '1페이즈 2인 처치 붕괴 · 2페이즈 제단+총공격 맞발동 시 코어 노출 +50%',
    escorts: [
      { name: '불멸의 모래거신', role: '모래·탱커', archetype: 'TANK', element: 'SAND' },
      { name: '심판의 강철사수', role: '강철·원거리', archetype: 'SNIPER', element: 'STEEL' },
      { name: '아포피스 태양사도', role: '태양·마법', archetype: 'MAGE', element: 'SUN' },
      { name: '영원의 오아시스 무녀', role: '오아시스·치유', archetype: 'HEALER', element: 'OASIS' },
    ],
  },
];

export function getStageScenarioSpec(stage: number): EnemyStageScenarioSpec {
  const safeIdx = Math.min(STAGE_SPECS.length - 1, Math.max(0, Math.floor(stage) - 1));
  return STAGE_SPECS[safeIdx] ?? STAGE_SPECS[0];
}

export function computeEnemyScenarioWagonHp(stage: number): number {
  const spec = getStageScenarioSpec(stage);
  const endlessExtra = stage > 10 ? 1 + (stage - 10) * 0.22 : 1;
  return Math.round(ENDGAME_BASE_WAGON_HP * spec.difficultyMult * endlessExtra);
}

export function computeEnemyScenarioWagonDef(stage: number): number {
  const spec = getStageScenarioSpec(stage);
  return Math.round(ENDGAME_BASE_WAGON_DEF + (spec.difficultyMult - 1) * 3.5);
}

export function computeMultiCoreCounterMult(
  attackerEl: ElementType,
  coreElements: readonly ElementType[]
): number {
  if (coreElements.length === 0) return 1.0;
  const targetCounter = ELEMENT_COUNTER_MAP_LOCAL[attackerEl];
  for (let i = 0; i < coreElements.length; i++) {
    if (coreElements[i] === targetCounter) {
      return 1.38;
    }
  }
  if (coreElements.length === 1 && ELEMENT_COUNTER_MAP_LOCAL[coreElements[0]] === attackerEl) {
    return 0.78;
  }
  return 1.0;
}
