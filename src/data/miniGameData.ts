export type MiniGameType = 'CLOCKWORK_CUT' | 'SUPPLY_CATCH' | 'MIRAGE_CHEST';

export const MINI_GAME_ORDER: readonly MiniGameType[] = [
  'CLOCKWORK_CUT',
  'SUPPLY_CATCH',
  'MIRAGE_CHEST',
];

export const MINI_GAME_TRIGGER_PROB = 0.35;
export const MINI_GAME_PITY_THRESHOLD = 3;
export const MAX_COMBINED_REWARD_MULT = 4.0;
export const AD_POST_MINIGAME_MULT = 1.5;
export const AD_STANDARD_VICTORY_MULT = 2.0;

export const CLOCKWORK_SWEET_MIN = 0.41;
export const CLOCKWORK_SWEET_MAX = 0.59;
export const CLOCKWORK_ATTEMPTS = 3;

export const SUPPLY_CATCH_DURATION_SEC = 10.0;
export const MIRAGE_MAX_STAGES = 3;

export interface MiniGameMeta {
  readonly type: MiniGameType;
  readonly name: string;
  readonly ruleDesc: string;
}

export const MINI_GAME_META: Record<MiniGameType, MiniGameMeta> = {
  CLOCKWORK_CUT: {
    type: 'CLOCKWORK_CUT',
    name: '고대 태엽 타이밍 컷',
    ruleDesc: '좌우로 왕복하는 바늘을 황금 구간(18%)에 맞춰 3회 정지시키세요!',
  },
  SUPPLY_CATCH: {
    type: 'SUPPLY_CATCH',
    name: '모래폭풍 보급 캐치',
    ruleDesc: '10초간 마차를 좌우로 움직여 보급품을 받고 폭탄을 피하세요!',
  },
  MIRAGE_CHEST: {
    type: 'MIRAGE_CHEST',
    name: '자파르의 신기루 상자',
    ruleDesc: '3개의 신기루 상자 중 보물을 고르세요 (최대 3단계, 폭탄 회피)!',
  },
};
