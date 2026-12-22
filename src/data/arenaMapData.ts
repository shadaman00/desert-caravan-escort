/**
 * Arena Map Master Data & 3-Zone Landscape Viewport Constants for PRD v3.0.
 * Zero DOM/Canvas/Audio dependencies — pure deterministic definitions.
 */

export const ARENA_VIEWPORT_WIDTH = 960;
export const ARENA_VIEWPORT_HEIGHT = 540;

/** Zone 1 (Top HUD): 54px (10.0%) */
export const ARENA_LAYER1_HEIGHT = 54;
/** Zone 2 (Fixed Arena Canvas): 396px (73.3%) */
export const ARENA_LAYER2_HEIGHT = 396;
/** Zone 3 (Bottom Steering & Controls): 90px (16.7%) */
export const ARENA_LAYER3_HEIGHT = 90;

export const ARENA_CANVAS_W = ARENA_VIEWPORT_WIDTH;
export const ARENA_CANVAS_H = ARENA_LAYER2_HEIGHT;

export const ARENA_WORLD_WIDTH = 1280;
export const ARENA_WORLD_HEIGHT = 720;

export const MINIMAP_WIDTH = 128;
export const MINIMAP_HEIGHT = 72;

export const PLAYER_SPAWN = { x: 180, y: 360 } as const;
export const ENEMY_SPAWN = { x: 1100, y: 360 } as const;

export const WAGON_HITBOX_W = 38;
export const WAGON_HITBOX_H = 32;
export const WAGON_BASE_HP = 1350;
export const WAGON_HP_PER_ARMOR_LV = 250;
export const MATCH_DURATION_SEC = 180;
export const SUDDEN_DEATH_START_SEC = 150;

export type ArenaMapId = 'ARENA_OASIS' | 'ARENA_CANYON' | 'ARENA_TEMPLE';

export type TerrainZoneKind = 'WATER_STREAM' | 'QUICKSAND' | 'SAND_FLAT';

export interface ArenaTerrainZone {
  readonly id: string;
  readonly kind: TerrainZoneKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly speedMult: number;
}

export type ObstacleKind = 'PALM_CLUSTER' | 'CANYON_ROCK' | 'TEMPLE_PILLAR';

export interface ArenaObstacle {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type CentralObjectiveKind = 'MIRAGE_SPRING' | 'SOLAR_CORE' | 'ANCIENT_ALTAR';

export interface ArenaCentralObjective {
  readonly kind: CentralObjectiveKind;
  readonly label: string;
  readonly desc: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly intervalSec: number;
  readonly durationSec: number;
  readonly healPerSec: number;
  readonly atkBonusMult: number;
  readonly pullForce: number;
  readonly hazardDps: number;
}

export interface ArenaPalette {
  readonly groundBase: string;
  readonly groundAccent: string;
  readonly borderTint: string;
  readonly obstacleFill: string;
  readonly obstacleStroke: string;
  readonly badgeBg: string;
}

export interface ArenaMapSpec {
  readonly id: ArenaMapId;
  readonly icon: string;
  readonly name: string;
  readonly subtitle: string;
  readonly stageRangeLabel: string;
  readonly objectiveBadge: string;
  readonly terrainTags: readonly string[];
  readonly tacticalTip: string;
  readonly recommendedTurretHint: string;
  readonly bgmId: string;
  readonly ambienceId: string;
  readonly playerSpawn: { readonly x: number; readonly y: number };
  readonly enemySpawn: { readonly x: number; readonly y: number };
  readonly obstacles: readonly ArenaObstacle[];
  readonly terrainZones: readonly ArenaTerrainZone[];
  readonly centralObjective: ArenaCentralObjective;
  readonly palette: ArenaPalette;
}

export const ARENA_MAP_SPECS: Record<ArenaMapId, ArenaMapSpec> = {
  ARENA_OASIS: {
    id: 'ARENA_OASIS',
    icon: '🏝',
    name: '사막 오아시스',
    subtitle: '황금 사막 개방 전장 · 중앙 샘물 회복',
    stageRangeLabel: 'Lv.1 · 3 · 6 · 7',
    objectiveBadge: '💧 신기루 샘물 · 5초마다 HP 회복',
    terrainTags: ['물길 +15%', '유사 -35%', '개방형 거울'],
    tacticalTip: '중앙 물길 가속 카이팅 및 거점 유지전에 유리',
    recommendedTurretHint: '레이저·작살포 기동 사격 추천',
    bgmId: 'BGM_DUNE_MARCH',
    ambienceId: 'AMB_OASIS',
    playerSpawn: PLAYER_SPAWN,
    enemySpawn: ENEMY_SPAWN,
    obstacles: [
      { id: 'oasis_palm_nw', kind: 'PALM_CLUSTER', x: 320, y: 170, width: 64, height: 64 },
      { id: 'oasis_palm_ne', kind: 'PALM_CLUSTER', x: 896, y: 170, width: 64, height: 64 },
      { id: 'oasis_palm_sw', kind: 'PALM_CLUSTER', x: 320, y: 486, width: 64, height: 64 },
      { id: 'oasis_palm_se', kind: 'PALM_CLUSTER', x: 896, y: 486, width: 64, height: 64 },
      { id: 'oasis_rock_nw', kind: 'CANYON_ROCK', x: 500, y: 130, width: 48, height: 48 },
      { id: 'oasis_rock_ne', kind: 'CANYON_ROCK', x: 732, y: 130, width: 48, height: 48 },
      { id: 'oasis_rock_sw', kind: 'CANYON_ROCK', x: 500, y: 542, width: 48, height: 48 },
      { id: 'oasis_rock_se', kind: 'CANYON_ROCK', x: 732, y: 542, width: 48, height: 48 },
    ],
    terrainZones: [
      {
        id: 'oasis_stream_center',
        kind: 'WATER_STREAM',
        x: 560,
        y: 120,
        width: 160,
        height: 480,
        speedMult: 1.15,
      },
      {
        id: 'oasis_sand_nw',
        kind: 'QUICKSAND',
        x: 390,
        y: 250,
        width: 84,
        height: 76,
        speedMult: 0.65,
      },
      {
        id: 'oasis_sand_ne',
        kind: 'QUICKSAND',
        x: 806,
        y: 250,
        width: 84,
        height: 76,
        speedMult: 0.65,
      },
      {
        id: 'oasis_sand_sw',
        kind: 'QUICKSAND',
        x: 390,
        y: 394,
        width: 84,
        height: 76,
        speedMult: 0.65,
      },
      {
        id: 'oasis_sand_se',
        kind: 'QUICKSAND',
        x: 806,
        y: 394,
        width: 84,
        height: 76,
        speedMult: 0.65,
      },
    ],
    centralObjective: {
      kind: 'MIRAGE_SPRING',
      label: '신기루 샘물',
      desc: '5초마다 아군·마차 HP 회복',
      x: 640,
      y: 360,
      radius: 70,
      intervalSec: 5,
      durationSec: 2.5,
      healPerSec: 18,
      atkBonusMult: 1.0,
      pullForce: 0,
      hazardDps: 0,
    },
    palette: {
      groundBase: '#d8ae68',
      groundAccent: '#c49348',
      borderTint: '#78502a',
      obstacleFill: '#6b4c30',
      obstacleStroke: '#3b2817',
      badgeBg: 'rgba(14, 116, 144, 0.32)',
    },
  },
  ARENA_CANYON: {
    id: 'ARENA_CANYON',
    icon: '🏜',
    name: '붉은 협곡',
    subtitle: '3-라인 전술 엄폐 · 중앙 태양 코어 ATK +20%',
    stageRangeLabel: 'Lv.2 · 4 · 8',
    objectiveBadge: '☀ 태양 코어 · 점령 시 팀 ATK +20%',
    terrainTags: ['3-라인 암벽 엄폐', '유사 -35%'],
    tacticalTip: '암벽 엄폐 활용 및 중앙 코어 선점 화력전',
    recommendedTurretHint: '박격포(암벽 월담) · 집중 화력 추천',
    bgmId: 'BGM_CANYON_AMBUSH',
    ambienceId: 'AMB_CANYON',
    playerSpawn: PLAYER_SPAWN,
    enemySpawn: ENEMY_SPAWN,
    obstacles: [
      { id: 'canyon_wall_nw', kind: 'CANYON_ROCK', x: 420, y: 156, width: 60, height: 112 },
      { id: 'canyon_wall_ne', kind: 'CANYON_ROCK', x: 800, y: 156, width: 60, height: 112 },
      { id: 'canyon_wall_sw', kind: 'CANYON_ROCK', x: 420, y: 452, width: 60, height: 112 },
      { id: 'canyon_wall_se', kind: 'CANYON_ROCK', x: 800, y: 452, width: 60, height: 112 },
      { id: 'canyon_boulder_nw', kind: 'CANYON_ROCK', x: 268, y: 96, width: 56, height: 56 },
      { id: 'canyon_boulder_ne', kind: 'CANYON_ROCK', x: 956, y: 96, width: 56, height: 56 },
      { id: 'canyon_boulder_sw', kind: 'CANYON_ROCK', x: 268, y: 568, width: 56, height: 56 },
      { id: 'canyon_boulder_se', kind: 'CANYON_ROCK', x: 956, y: 568, width: 56, height: 56 },
    ],
    terrainZones: [
      {
        id: 'canyon_quick_n1',
        kind: 'QUICKSAND',
        x: 520,
        y: 196,
        width: 90,
        height: 68,
        speedMult: 0.65,
      },
      {
        id: 'canyon_quick_n2',
        kind: 'QUICKSAND',
        x: 670,
        y: 196,
        width: 90,
        height: 68,
        speedMult: 0.65,
      },
      {
        id: 'canyon_quick_s1',
        kind: 'QUICKSAND',
        x: 520,
        y: 456,
        width: 90,
        height: 68,
        speedMult: 0.65,
      },
      {
        id: 'canyon_quick_s2',
        kind: 'QUICKSAND',
        x: 670,
        y: 456,
        width: 90,
        height: 68,
        speedMult: 0.65,
      },
    ],
    centralObjective: {
      kind: 'SOLAR_CORE',
      label: '태양 코어',
      desc: '점령 시 팀 공격력 +20%',
      x: 640,
      y: 360,
      radius: 65,
      intervalSec: 1,
      durationSec: 1,
      healPerSec: 0,
      atkBonusMult: 1.2,
      pullForce: 0,
      hazardDps: 0,
    },
    palette: {
      groundBase: '#b86843',
      groundAccent: '#974f30',
      borderTint: '#5d2b18',
      obstacleFill: '#6d311d',
      obstacleStroke: '#38150b',
      badgeBg: 'rgba(180, 83, 9, 0.36)',
    },
  },
  ARENA_TEMPLE: {
    id: 'ARENA_TEMPLE',
    icon: '🏛',
    name: '모래폭풍 신전',
    subtitle: '신전 기둥 교전 · 15초 주기 소용돌이',
    stageRangeLabel: 'Lv.5 · 9 · 10',
    objectiveBadge: '🌪 고대 제단 · 15초마다 소용돌이 흡인',
    terrainTags: ['8기둥 밀집 엄폐', '진입 물길 +15%', '유사 -35%'],
    tacticalTip: '기둥 시야 차단 교전 및 소용돌이 타이밍 대시 이탈',
    recommendedTurretHint: '박격포 · 근접 전위 호위 조합 추천',
    bgmId: 'BGM_MIRAGE_STORM',
    ambienceId: 'AMB_STORM',
    playerSpawn: PLAYER_SPAWN,
    enemySpawn: ENEMY_SPAWN,
    obstacles: [
      { id: 'temple_pillar_nw', kind: 'TEMPLE_PILLAR', x: 350, y: 170, width: 64, height: 64 },
      { id: 'temple_pillar_ne', kind: 'TEMPLE_PILLAR', x: 866, y: 170, width: 64, height: 64 },
      { id: 'temple_pillar_sw', kind: 'TEMPLE_PILLAR', x: 350, y: 486, width: 64, height: 64 },
      { id: 'temple_pillar_se', kind: 'TEMPLE_PILLAR', x: 866, y: 486, width: 64, height: 64 },
      { id: 'temple_inner_nw', kind: 'TEMPLE_PILLAR', x: 510, y: 230, width: 52, height: 52 },
      { id: 'temple_inner_ne', kind: 'TEMPLE_PILLAR', x: 718, y: 230, width: 52, height: 52 },
      { id: 'temple_inner_sw', kind: 'TEMPLE_PILLAR', x: 510, y: 438, width: 52, height: 52 },
      { id: 'temple_inner_se', kind: 'TEMPLE_PILLAR', x: 718, y: 438, width: 52, height: 52 },
    ],
    terrainZones: [
      {
        id: 'temple_quick_top',
        kind: 'QUICKSAND',
        x: 580,
        y: 86,
        width: 120,
        height: 70,
        speedMult: 0.65,
      },
      {
        id: 'temple_quick_bot',
        kind: 'QUICKSAND',
        x: 580,
        y: 564,
        width: 120,
        height: 70,
        speedMult: 0.65,
      },
      {
        id: 'temple_stream_w',
        kind: 'WATER_STREAM',
        x: 240,
        y: 310,
        width: 100,
        height: 100,
        speedMult: 1.15,
      },
      {
        id: 'temple_stream_e',
        kind: 'WATER_STREAM',
        x: 940,
        y: 310,
        width: 100,
        height: 100,
        speedMult: 1.15,
      },
    ],
    centralObjective: {
      kind: 'ANCIENT_ALTAR',
      label: '고대 제단',
      desc: '15초마다 모래 소용돌이 발동',
      x: 640,
      y: 360,
      radius: 72,
      intervalSec: 15,
      durationSec: 3,
      healPerSec: 0,
      atkBonusMult: 1.0,
      pullForce: 90,
      hazardDps: 8,
    },
    palette: {
      groundBase: '#8c7a62',
      groundAccent: '#71604a',
      borderTint: '#3e352a',
      obstacleFill: '#5c5347',
      obstacleStroke: '#2b251f',
      badgeBg: 'rgba(109, 40, 217, 0.34)',
    },
  },
};

export const ARENA_MAP_ORDER: readonly ArenaMapId[] = [
  'ARENA_OASIS',
  'ARENA_CANYON',
  'ARENA_TEMPLE',
];

export const STAGE_ARENA_MAP_ORDER: readonly ArenaMapId[] = [
  'ARENA_OASIS',  // Lv.1 아포피스 잔재 마차 (밝은 황금 오아시스 입문 전장)
  'ARENA_CANYON', // Lv.2 붉은 협곡 약탈 기함
  'ARENA_OASIS',  // Lv.3 신기루 오아시스 수송함
  'ARENA_CANYON', // Lv.4 태양열 공성 화염차
  'ARENA_TEMPLE', // Lv.5 철갑 전갈 중장갑차
  'ARENA_OASIS',  // Lv.6 쌍두 모래폭풍 요새
  'ARENA_OASIS',  // Lv.7 황금 신기루 왕실 마차
  'ARENA_CANYON', // Lv.8 심연의 열토 파쇄차
  'ARENA_TEMPLE', // Lv.9 고대 태양신전 근위 기함
  'ARENA_TEMPLE', // Lv.10 태초의 아포피스 오행 패왕차
];

export function getAutoArenaMapIdForStage(stage: number): ArenaMapId {
  const safeIdx = Math.min(
    STAGE_ARENA_MAP_ORDER.length - 1,
    Math.max(0, Math.floor(stage) - 1)
  );
  return STAGE_ARENA_MAP_ORDER[safeIdx] ?? 'ARENA_TEMPLE';
}

export function getArenaMapByStage(stage: number): ArenaMapSpec {
  return ARENA_MAP_SPECS[getAutoArenaMapIdForStage(stage)];
}

export function getArenaMapById(id: ArenaMapId): ArenaMapSpec {
  return ARENA_MAP_SPECS[id] ?? ARENA_MAP_SPECS.ARENA_OASIS;
}

export function resolveArenaMapSpec(
  selectedMapId: ArenaMapId | 'AUTO',
  stage: number
): ArenaMapSpec {
  const mapId = selectedMapId === 'AUTO' ? getAutoArenaMapIdForStage(stage) : selectedMapId;
  return getArenaMapById(mapId);
}
