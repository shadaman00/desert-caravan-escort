import {
  AD_POST_MINIGAME_MULT,
  AD_STANDARD_VICTORY_MULT,
  CLOCKWORK_ATTEMPTS,
  CLOCKWORK_SWEET_MAX,
  CLOCKWORK_SWEET_MIN,
  MAX_COMBINED_REWARD_MULT,
  MINI_GAME_ORDER,
  MINI_GAME_PITY_THRESHOLD,
  MINI_GAME_TRIGGER_PROB,
  MIRAGE_MAX_STAGES,
  SUPPLY_CATCH_DURATION_SEC,
  type MiniGameType,
} from '@/data/miniGameData';
import type { ChestTier } from '@/data/upgradeItemData';

export interface MiniGameTriggerDecision {
  readonly triggered: boolean;
  readonly type: MiniGameType | null;
  readonly nextPityCount: number;
  readonly guaranteedByPity: boolean;
}

export interface MiniGameResultPayload {
  readonly type: MiniGameType;
  readonly goldMult: number;
  readonly bonusGold: number;
  readonly bonusGears: number;
  readonly bonusPlates: number;
  readonly bonusTomes: number;
  readonly bonusChestTier: ChestTier | null;
  readonly summary: string;
}

export type SupplyItemKind = 'GOLD' | 'GEAR' | 'CHEST' | 'BOMB';

export interface SupplyDropToken {
  readonly id: number;
  readonly kind: SupplyItemKind;
  x01: number;
  y01: number;
  vyPerSec: number;
  collected: boolean;
}

export interface MiniGameRuntimeState {
  type: MiniGameType;
  finished: boolean;
  // Clockwork
  needlePos01: number;
  needleDir: 1 | -1;
  attemptsUsed: number;
  hits: number;
  adRetryAvailable: boolean;
  // Supply Catch
  wagonX01: number;
  supplyRemainSec: number;
  caughtGold: number;
  caughtGears: number;
  caughtChests: number;
  bombHits: number;
  tokens: SupplyDropToken[];
  // Mirage Chest
  mirageStage: number;
  mirageBusted: boolean;
  mirageAdRescued: boolean;
  mirageLastPickDesc: string;
  // Final result when finished
  result: MiniGameResultPayload | null;
}

export function evaluateMiniGameTrigger(
  currentPityCount: number,
  lastType: MiniGameType | null,
  triggerRoll01: number,
  pickRoll01: number
): MiniGameTriggerDecision {
  const safePity = Math.max(0, Math.floor(currentPityCount));
  const guaranteedByPity = safePity + 1 >= MINI_GAME_PITY_THRESHOLD;
  const triggered = guaranteedByPity || triggerRoll01 < MINI_GAME_TRIGGER_PROB;

  if (!triggered) {
    return {
      triggered: false,
      type: null,
      nextPityCount: safePity + 1,
      guaranteedByPity: false,
    };
  }

  let poolCount = 0;
  const candidates: MiniGameType[] = [];
  for (let i = 0; i < MINI_GAME_ORDER.length; i++) {
    const t = MINI_GAME_ORDER[i];
    if (lastType === null || t !== lastType) {
      candidates.push(t);
      poolCount += 1;
    }
  }
  const idx = Math.min(
    poolCount - 1,
    Math.max(0, Math.floor(Math.max(0, Math.min(0.999999, pickRoll01)) * poolCount))
  );

  return {
    triggered: true,
    type: candidates[idx],
    nextPityCount: 0,
    guaranteedByPity,
  };
}

export function computeAmplifiedMultiplier(
  miniGameMult: number,
  usedMiniGame: boolean,
  watchRewardedAd: boolean
): number {
  if (!watchRewardedAd) {
    return usedMiniGame ? Math.max(1.0, Math.min(MAX_COMBINED_REWARD_MULT, miniGameMult)) : 1.0;
  }
  if (!usedMiniGame) {
    return AD_STANDARD_VICTORY_MULT;
  }
  return Math.min(
    MAX_COMBINED_REWARD_MULT,
    Number((Math.max(1.0, miniGameMult) * AD_POST_MINIGAME_MULT).toFixed(2))
  );
}

export function evaluateClockworkCut(hits: number): MiniGameResultPayload {
  const safeHits = Math.max(0, Math.min(CLOCKWORK_ATTEMPTS, Math.floor(hits)));
  if (safeHits >= 3) {
    return {
      type: 'CLOCKWORK_CUT',
      goldMult: 2.5,
      bonusGold: 0,
      bonusGears: 2,
      bonusPlates: 2,
      bonusTomes: 0,
      bonusChestTier: 'rare',
      summary: '3회 완벽 정지! 금화 2.5배 + 희귀 유물 상자 + 강철판 2 획득',
    };
  }
  if (safeHits === 2) {
    return {
      type: 'CLOCKWORK_CUT',
      goldMult: 1.8,
      bonusGold: 0,
      bonusGears: 1,
      bonusPlates: 2,
      bonusTomes: 0,
      bonusChestTier: null,
      summary: '2회 정지 성공! 금화 1.8배 + 강화 강철판 2 획득',
    };
  }
  if (safeHits === 1) {
    return {
      type: 'CLOCKWORK_CUT',
      goldMult: 1.3,
      bonusGold: 0,
      bonusGears: 1,
      bonusPlates: 0,
      bonusTomes: 0,
      bonusChestTier: null,
      summary: '1회 정지 성공! 금화 1.3배 + 고대 태엽 1 획득',
    };
  }
  return {
    type: 'CLOCKWORK_CUT',
    goldMult: 1.2,
    bonusGold: 0,
    bonusGears: 0,
    bonusPlates: 0,
    bonusTomes: 0,
    bonusChestTier: null,
    summary: '태엽 참가 보상! 금화 1.2배 적용',
  };
}

export function evaluateSupplyCatch(
  caughtGold: number,
  caughtGears: number,
  caughtChests: number,
  bombHits: number
): MiniGameResultPayload {
  const cleanBonus = bombHits === 0 ? 2 : 1;
  const goldMult = bombHits === 0 ? 1.6 : 1.25;
  return {
    type: 'SUPPLY_CATCH',
    goldMult,
    bonusGold: Math.max(0, Math.floor(caughtGold)) * cleanBonus,
    bonusGears: Math.max(0, Math.floor(caughtGears)) * cleanBonus,
    bonusPlates: bombHits === 0 ? 1 : 0,
    bonusTomes: 0,
    bonusChestTier: caughtChests > 0 ? 'common' : null,
    summary:
      bombHits === 0
        ? `폭탄 무피격 완주! 수집 보상 2배 + 금화 1.6배`
        : `보급 회수 완료 (폭탄 피격 ${bombHits}회) · 금화 1.25배`,
  };
}

export function evaluateMirageChest(
  clearedStage: number,
  busted: boolean,
  adRescued: boolean
): MiniGameResultPayload {
  const effectiveStage = busted && !adRescued ? 0 : Math.max(0, Math.min(3, clearedStage));
  if (effectiveStage >= 3) {
    return {
      type: 'MIRAGE_CHEST',
      goldMult: 3.0,
      bonusGold: 0,
      bonusGears: 3,
      bonusPlates: 0,
      bonusTomes: 5,
      bonusChestTier: 'legend',
      summary: '신기루 3단계 돌파! 금화 3.0배 + 전설 유물 상자 획득!',
    };
  }
  if (effectiveStage === 2) {
    return {
      type: 'MIRAGE_CHEST',
      goldMult: 2.0,
      bonusGold: 0,
      bonusGears: 3,
      bonusPlates: 0,
      bonusTomes: 5,
      bonusChestTier: 'rare',
      summary: '신기루 2단계 정산! 금화 2.0배 + 희귀 상자 + 교본 5',
    };
  }
  if (effectiveStage === 1) {
    return {
      type: 'MIRAGE_CHEST',
      goldMult: 1.4,
      bonusGold: 0,
      bonusGears: 3,
      bonusPlates: 0,
      bonusTomes: 0,
      bonusChestTier: 'common',
      summary: '신기루 1단계 정산! 금화 1.4배 + 일반 상자 + 태엽 3',
    };
  }
  return {
    type: 'MIRAGE_CHEST',
    goldMult: 1.2,
    bonusGold: 0,
    bonusGears: 0,
    bonusPlates: 0,
    bonusTomes: 0,
    bonusChestTier: null,
    summary: '모래 함정 발동! 참가 보상 금화 1.2배 적용',
  };
}

/**
 * Pure interactive runtime manager for the 3 PRD v3.0 Post-Victory Mini-Games.
 */
export class MiniGameManager {
  private readonly state: MiniGameRuntimeState = {
    type: 'CLOCKWORK_CUT',
    finished: false,
    needlePos01: 0.1,
    needleDir: 1,
    attemptsUsed: 0,
    hits: 0,
    adRetryAvailable: true,
    wagonX01: 0.5,
    supplyRemainSec: SUPPLY_CATCH_DURATION_SEC,
    caughtGold: 0,
    caughtGears: 0,
    caughtChests: 0,
    bombHits: 0,
    tokens: [],
    mirageStage: 0,
    mirageBusted: false,
    mirageAdRescued: false,
    mirageLastPickDesc: '3개의 상자 중 하나를 선택하세요!',
    result: null,
  };

  private supplySpawnAccumSec = 0;
  private nextTokenId = 1;

  public startSession(type: MiniGameType): void {
    this.state.type = type;
    this.state.finished = false;
    this.state.needlePos01 = 0.12;
    this.state.needleDir = 1;
    this.state.attemptsUsed = 0;
    this.state.hits = 0;
    this.state.adRetryAvailable = true;

    this.state.wagonX01 = 0.5;
    this.state.supplyRemainSec = SUPPLY_CATCH_DURATION_SEC;
    this.state.caughtGold = 0;
    this.state.caughtGears = 0;
    this.state.caughtChests = 0;
    this.state.bombHits = 0;
    this.state.tokens = [];
    this.supplySpawnAccumSec = 0.25;
    this.nextTokenId = 1;

    this.state.mirageStage = 0;
    this.state.mirageBusted = false;
    this.state.mirageAdRescued = false;
    this.state.mirageLastPickDesc = '1단계 도전을 위해 상자 1개를 선택하세요!';
    this.state.result = null;
  }

  public getState(): Readonly<MiniGameRuntimeState> {
    return this.state;
  }

  public update(dtSec: number, spawnRoll01?: number, xRoll01?: number): void {
    if (this.state.finished || dtSec <= 0) return;

    if (this.state.type === 'CLOCKWORK_CUT') {
      const speedPerSec = 1.35;
      let next = this.state.needlePos01 + this.state.needleDir * speedPerSec * dtSec;
      if (next >= 1) {
        next = 1;
        this.state.needleDir = -1;
      } else if (next <= 0) {
        next = 0;
        this.state.needleDir = 1;
      }
      this.state.needlePos01 = next;
      return;
    }

    if (this.state.type === 'SUPPLY_CATCH') {
      this.state.supplyRemainSec = Math.max(0, this.state.supplyRemainSec - dtSec);
      this.supplySpawnAccumSec += dtSec;
      if (this.supplySpawnAccumSec >= 0.65 && this.state.supplyRemainSec > 0.8) {
        this.supplySpawnAccumSec = 0;
        const r = spawnRoll01 ?? Math.random();
        const kind: SupplyItemKind =
          r < 0.2 ? 'BOMB' : r < 0.35 ? 'CHEST' : r < 0.65 ? 'GEAR' : 'GOLD';
        const x = 0.1 + 0.8 * (xRoll01 ?? Math.random());
        this.state.tokens.push({
          id: this.nextTokenId++,
          kind,
          x01: x,
          y01: 0,
          vyPerSec: 0.42,
          collected: false,
        });
      }

      for (let i = 0; i < this.state.tokens.length; i++) {
        const tok = this.state.tokens[i];
        if (tok.collected) continue;
        tok.y01 += tok.vyPerSec * dtSec;
        if (tok.y01 >= 0.78 && tok.y01 <= 0.96 && Math.abs(tok.x01 - this.state.wagonX01) <= 0.14) {
          tok.collected = true;
          if (tok.kind === 'GOLD') this.state.caughtGold += 25;
          else if (tok.kind === 'GEAR') this.state.caughtGears += 1;
          else if (tok.kind === 'CHEST') this.state.caughtChests += 1;
          else this.state.bombHits += 1;
        } else if (tok.y01 > 1.05) {
          tok.collected = true;
        }
      }

      if (this.state.supplyRemainSec <= 0) {
        this.state.finished = true;
        this.state.result = evaluateSupplyCatch(
          this.state.caughtGold,
          this.state.caughtGears,
          this.state.caughtChests,
          this.state.bombHits
        );
      }
    }
  }

  public stopClockworkNeedle(): boolean {
    if (this.state.type !== 'CLOCKWORK_CUT' || this.state.finished) return false;
    this.state.attemptsUsed += 1;
    const hit =
      this.state.needlePos01 >= CLOCKWORK_SWEET_MIN &&
      this.state.needlePos01 <= CLOCKWORK_SWEET_MAX;
    if (hit) {
      this.state.hits += 1;
    }
    if (this.state.attemptsUsed >= CLOCKWORK_ATTEMPTS) {
      this.state.finished = true;
      this.state.result = evaluateClockworkCut(this.state.hits);
    }
    return hit;
  }

  public retryClockworkMissed(): boolean {
    if (
      this.state.type !== 'CLOCKWORK_CUT' ||
      !this.state.finished ||
      !this.state.adRetryAvailable ||
      this.state.hits >= CLOCKWORK_ATTEMPTS
    ) {
      return false;
    }
    this.state.adRetryAvailable = false;
    this.state.finished = false;
    this.state.attemptsUsed = CLOCKWORK_ATTEMPTS - 1;
    this.state.result = null;
    return true;
  }

  public setSupplyWagonX(x01: number): void {
    this.state.wagonX01 = Math.max(0.08, Math.min(0.92, x01));
  }

  public nudgeSupplyWagon(delta01: number): void {
    this.setSupplyWagonX(this.state.wagonX01 + delta01);
  }

  public pickMirageBox(boxIdx: number, trapBoxIdx?: number): boolean {
    if (this.state.type !== 'MIRAGE_CHEST' || this.state.finished) return false;
    const trap = trapBoxIdx ?? Math.floor(Math.random() * 3);
    if (boxIdx === trap) {
      this.state.mirageBusted = true;
      this.state.finished = true;
      this.state.mirageLastPickDesc = '모래 함정 발동! 광고로 기존 단계 보상을 보존할 수 있습니다.';
      this.state.result = evaluateMirageChest(this.state.mirageStage, true, false);
      return false;
    }

    this.state.mirageStage = Math.min(MIRAGE_MAX_STAGES, this.state.mirageStage + 1);
    if (this.state.mirageStage >= MIRAGE_MAX_STAGES) {
      this.state.finished = true;
      this.state.mirageLastPickDesc = '3단계 전설 신기루 상자 획득 성공!';
      this.state.result = evaluateMirageChest(this.state.mirageStage, false, false);
    } else {
      this.state.mirageLastPickDesc = `${this.state.mirageStage}단계 보물 확보! 다음 단계 도전 또는 정산 가능`;
    }
    return true;
  }

  public cashOutMirage(): void {
    if (this.state.type !== 'MIRAGE_CHEST' || this.state.finished) return;
    this.state.finished = true;
    this.state.result = evaluateMirageChest(this.state.mirageStage, false, false);
  }

  public rescueMirageWithAd(): boolean {
    if (this.state.type !== 'MIRAGE_CHEST' || !this.state.mirageBusted || this.state.mirageAdRescued) {
      return false;
    }
    this.state.mirageAdRescued = true;
    const savedStage = Math.max(1, this.state.mirageStage);
    this.state.mirageStage = savedStage;
    this.state.mirageLastPickDesc = `자파르 광고 보존 완료! ${savedStage}단계 보상 확보`;
    this.state.result = evaluateMirageChest(savedStage, false, true);
    return true;
  }
}
