import type { WagonTurretType } from './saveStore';

export type CargoGambitId =
  | 'NONE'
  | 'GOLDEN_SPICE'
  | 'SEALED_CLOCKWORK'
  | 'UNSTABLE_POWDER';

export interface CargoGambitSpec {
  readonly id: CargoGambitId;
  readonly name: string;
  readonly icon: string;
  readonly shortDesc: string;
  readonly moveSpeedMult: number;
  readonly victoryGoldMult: number;
  readonly enemyAtkMult: number;
  readonly hpThresholdForDoubleMats: number | null;
  readonly materialMult: number;
  readonly playerDamageTakenMult: number;
  readonly dashShattersBossShield: boolean;
  readonly badgeColor: string;
}

export const CARGO_GAMBIT_ORDER: readonly CargoGambitId[] = [
  'NONE',
  'GOLDEN_SPICE',
  'SEALED_CLOCKWORK',
  'UNSTABLE_POWDER',
];

export const CARGO_GAMBIT_SPECS: Record<CargoGambitId, CargoGambitSpec> = {
  NONE: {
    id: 'NONE',
    name: '화물 없음',
    icon: '📦',
    shortDesc: '표준 주행',
    moveSpeedMult: 1.0,
    victoryGoldMult: 1.0,
    enemyAtkMult: 1.0,
    hpThresholdForDoubleMats: null,
    materialMult: 1.0,
    playerDamageTakenMult: 1.0,
    dashShattersBossShield: false,
    badgeColor: '#94a3b8',
  },
  GOLDEN_SPICE: {
    id: 'GOLDEN_SPICE',
    name: '황금 향신료',
    icon: '🧂',
    shortDesc: '이속 -8% · 승리 금화 +40%',
    moveSpeedMult: 0.92,
    victoryGoldMult: 1.4,
    enemyAtkMult: 1.0,
    hpThresholdForDoubleMats: null,
    materialMult: 1.0,
    playerDamageTakenMult: 1.0,
    dashShattersBossShield: false,
    badgeColor: '#facc15',
  },
  SEALED_CLOCKWORK: {
    id: 'SEALED_CLOCKWORK',
    name: '봉인된 태엽함',
    icon: '⚙',
    shortDesc: '적 화력 +15% · HP≥60% 승리 시 재료 2배',
    moveSpeedMult: 1.0,
    victoryGoldMult: 1.0,
    enemyAtkMult: 1.15,
    hpThresholdForDoubleMats: 0.6,
    materialMult: 2.0,
    playerDamageTakenMult: 1.0,
    dashShattersBossShield: false,
    badgeColor: '#38bdf8',
  },
  UNSTABLE_POWDER: {
    id: 'UNSTABLE_POWDER',
    name: '불안정한 화약통',
    icon: '💣',
    shortDesc: '피격 +15% · 대시 충돌 시 보스 실드 파쇄',
    moveSpeedMult: 1.0,
    victoryGoldMult: 1.0,
    enemyAtkMult: 1.0,
    hpThresholdForDoubleMats: null,
    materialMult: 1.0,
    playerDamageTakenMult: 1.15,
    dashShattersBossShield: true,
    badgeColor: '#f97316',
  },
};

export type TurretCadenceKind = 'MOLTEN_SHELL' | 'PIERCING_STAKE' | 'OVERHEAT_BEAM';

export interface TurretCadenceSpec {
  readonly kind: TurretCadenceKind;
  readonly name: string;
  readonly shortDesc: string;
  readonly damageMult: number;
  readonly defenseShredPct: number;
  readonly shredDurationSec: number;
  readonly colorHex: string;
}

export const TURRET_CADENCE_WINDOW_SEC = 7.0;
export const TURRET_CADENCE_COOLDOWN_SEC = 6.0;

export const TURRET_CADENCE_SPECS: Record<TurretCadenceKind, TurretCadenceSpec> = {
  MOLTEN_SHELL: {
    kind: 'MOLTEN_SHELL',
    name: '용암 파열탄',
    shortDesc: '적 방어 -20% (5초) · 피해 1.25×',
    damageMult: 1.25,
    defenseShredPct: 0.2,
    shredDurationSec: 5.0,
    colorHex: '#f97316',
  },
  PIERCING_STAKE: {
    kind: 'PIERCING_STAKE',
    name: '관통 말뚝',
    shortDesc: '코어/링크 피해 +45%',
    damageMult: 1.45,
    defenseShredPct: 0,
    shredDurationSec: 0,
    colorHex: '#cbd5e1',
  },
  OVERHEAT_BEAM: {
    kind: 'OVERHEAT_BEAM',
    name: '과열 집속빔',
    shortDesc: '피해 +35% · 화상/실드 추가타',
    damageMult: 1.35,
    defenseShredPct: 0,
    shredDurationSec: 0,
    colorHex: '#facc15',
  },
};

/**
 * Evaluates Wu Xing Sangsaeng turret switch chains (LASER->MORTAR->HARPOON->LASER).
 */
export function evaluateTurretCadence(
  prevTurret: WagonTurretType | null,
  nextTurret: WagonTurretType
): TurretCadenceSpec | null {
  if (!prevTurret || prevTurret === nextTurret) return null;
  if (prevTurret === 'LASER' && nextTurret === 'MORTAR') {
    return TURRET_CADENCE_SPECS.MOLTEN_SHELL;
  }
  if (prevTurret === 'MORTAR' && nextTurret === 'HARPOON') {
    return TURRET_CADENCE_SPECS.PIERCING_STAKE;
  }
  if (prevTurret === 'HARPOON' && nextTurret === 'LASER') {
    return TURRET_CADENCE_SPECS.OVERHEAT_BEAM;
  }
  return null;
}

export type TerrainReactionKind = 'STEAM_SMOKE' | 'GLASSIFIED_TRAP' | 'SAND_VORTEX';

export interface TerrainReactionSpec {
  readonly kind: TerrainReactionKind;
  readonly label: string;
  readonly durationSec: number;
  readonly radiusPx: number;
  readonly rangedEvasionBonus: number;
  readonly rootDurationSec: number;
  readonly pullSpeedPx: number;
  readonly colorHex: string;
}

export const TERRAIN_REACTION_SPECS: Record<TerrainReactionKind, TerrainReactionSpec> = {
  STEAM_SMOKE: {
    kind: 'STEAM_SMOKE',
    label: '증기 연막! (회피 +55%)',
    durationSec: 4.0,
    radiusPx: 120,
    rangedEvasionBonus: 0.55,
    rootDurationSec: 0,
    pullSpeedPx: 0,
    colorHex: '#e2e8f0',
  },
  GLASSIFIED_TRAP: {
    kind: 'GLASSIFIED_TRAP',
    label: '유리화 속박! (2초 정지)',
    durationSec: 2.0,
    radiusPx: 110,
    rangedEvasionBonus: 0,
    rootDurationSec: 2.0,
    pullSpeedPx: 0,
    colorHex: '#f59e0b',
  },
  SAND_VORTEX: {
    kind: 'SAND_VORTEX',
    label: '모래 회오리! (진형 붕괴)',
    durationSec: 3.5,
    radiusPx: 140,
    rangedEvasionBonus: 0,
    rootDurationSec: 0,
    pullSpeedPx: 95,
    colorHex: '#22c55e',
  },
};

export type WagonTrophyId =
  | 'NONE'
  | 'SCORPION_BUMPER'
  | 'SOLAR_TEMPLE_BANNER'
  | 'APOPHIS_CROWN';

export interface WagonTrophySpec {
  readonly id: WagonTrophyId;
  readonly name: string;
  readonly icon: string;
  readonly unlockStage: number;
  readonly unlockLabel: string;
  readonly colorHex: string;
}

export const WAGON_TROPHY_ORDER: readonly WagonTrophyId[] = [
  'NONE',
  'SCORPION_BUMPER',
  'SOLAR_TEMPLE_BANNER',
  'APOPHIS_CROWN',
];

export const WAGON_TROPHY_SPECS: Record<WagonTrophyId, WagonTrophySpec> = {
  NONE: {
    id: 'NONE',
    name: '미장착',
    icon: '—',
    unlockStage: 0,
    unlockLabel: '기본',
    colorHex: '#94a3b8',
  },
  SCORPION_BUMPER: {
    id: 'SCORPION_BUMPER',
    name: '전갈 뿔 범퍼',
    icon: '🦂',
    unlockStage: 3,
    unlockLabel: 'Lv.3 정복 해금',
    colorHex: '#38bdf8',
  },
  SOLAR_TEMPLE_BANNER: {
    id: 'SOLAR_TEMPLE_BANNER',
    name: '태양신전 깃발',
    icon: '🚩',
    unlockStage: 6,
    unlockLabel: 'Lv.6 정복 해금',
    colorHex: '#f59e0b',
  },
  APOPHIS_CROWN: {
    id: 'APOPHIS_CROWN',
    name: '아포피스 왕관',
    icon: '👑',
    unlockStage: 10,
    unlockLabel: 'Lv.10 정복 해금',
    colorHex: '#c084fc',
  },
};

export type MatchMvpCategory =
  | 'BOSS_HIJACK'
  | 'SHIELD_SHATTER'
  | 'LINK_BREAK'
  | 'TERRAIN_REACTION'
  | 'TURRET_CADENCE'
  | 'TOP_DAMAGE';

export interface MatchMvpEvent {
  readonly category: MatchMvpCategory;
  readonly headline: string;
}

export interface MatchMvpTrackerSnapshot {
  readonly linkBreakerName: string | null;
  readonly linkBreakSec: number | null;
  readonly terrainReactionCount: number;
  readonly lastTerrainLabel: string | null;
  readonly cadenceShotCount: number;
  readonly bossPartHijackCount: number;
  readonly shieldShatteredByPowder: boolean;
  readonly topDamagerName: string | null;
  readonly topDamageAmount: number;
}

export function computeMatchMvpHeadline(tracker: MatchMvpTrackerSnapshot): MatchMvpEvent {
  if (tracker.bossPartHijackCount > 0) {
    return {
      category: 'BOSS_HIJACK',
      headline: `파손된 보스 부품을 ${tracker.bossPartHijackCount}회 역이용하여 전세를 뒤집었습니다!`,
    };
  }
  if (tracker.shieldShatteredByPowder) {
    return {
      category: 'SHIELD_SHATTER',
      headline: '화약통 대시 충돌로 적 마차 보호막을 단숨에 분쇄했습니다!',
    };
  }
  if (tracker.linkBreakerName && tracker.linkBreakSec !== null) {
    return {
      category: 'LINK_BREAK',
      headline: `${tracker.linkBreakerName}이(가) ${Math.max(1, Math.round(tracker.linkBreakSec))}초 만에 적 코어 링크를 끊어 피해감소를 무력화했습니다!`,
    };
  }
  if (tracker.terrainReactionCount > 0) {
    return {
      category: 'TERRAIN_REACTION',
      headline: `지형 × 오행 화학 반응(${tracker.lastTerrainLabel ?? '전술 연쇄'}) ${tracker.terrainReactionCount}회 발동으로 유리한 전장을 구축했습니다!`,
    };
  }
  if (tracker.cadenceShotCount > 0) {
    return {
      category: 'TURRET_CADENCE',
      headline: `포탑 상생 연쇄 사격 ${tracker.cadenceShotCount}회로 집중 화력을 폭발시켰습니다!`,
    };
  }
  if (tracker.topDamagerName && tracker.topDamageAmount > 0) {
    return {
      category: 'TOP_DAMAGE',
      headline: `${tracker.topDamagerName}이(가) 누적 ${Math.round(tracker.topDamageAmount)} 피해를 기록하며 진영을 이끌었습니다!`,
    };
  }
  return {
    category: 'TOP_DAMAGE',
    headline: '캐러밴 호위대가 끝까지 마차 사수 임무를 수행했습니다.',
  };
}
