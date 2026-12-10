import { MINI_GAME_META, type MiniGameType } from '@/data/miniGameData';
import type { MatchRewardSettlement } from '@/systems/UpgradeEconomy';

export interface EndingCelebrationState {
  visible: boolean;
  firstClear: boolean;
  stageCleared: number;
  winsCount: number;
  synergyTriggersTotal: number;
  bonusText: string;
}

export interface DefeatDiagnosisState {
  readonly tier: 'STRATEGY_MISSING' | 'POWER_GAP';
  readonly headline: string;
  readonly detail: string;
  readonly actionLabel: string;
}

export interface VictoryRewardState {
  visible: boolean;
  won: boolean;
  elapsedMatchSec: number;
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  baseReward: MatchRewardSettlement | null;
  totalGoldEarned: number;
  totalGearsEarned: number;
  pendingMiniGameType: MiniGameType | null;
  miniGameCompleted: boolean;
  miniGameSummary: string | null;
  adAmplified: boolean;
  endingCelebration?: EndingCelebrationState | null;
  defeatDiagnosis?: DefeatDiagnosisState | null;
  mvpBriefing?: { headline: string; category: string } | null;
  unlockedTrophyName?: string | null;
}

export interface VictoryRewardCallbacks {
  onLaunchMiniGame: () => void;
  onAmplifyViaAd: () => void;
  onOpenCamp: () => void;
  onOpenFormation?: () => void;
  onOpenUpgrade?: () => void;
  onRematch: () => void;
  onQuitToTitle: () => void;
}

/**
 * Post-Match Victory/Defeat Modal with Mini-Game Invitation & Jafar Rewarded Ad Amplification.
 * Retains exact data-testids (`match-result-overlay`, `match-result-title`, `btn-rematch`, etc.).
 */
export class VictoryRewardModal {
  private readonly overlayEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly summaryEl: HTMLElement;
  private readonly rewardsEl: HTMLElement;
  private readonly bonusNoteEl: HTMLElement;
  private readonly defeatDiagEl: HTMLElement;
  private readonly defeatDiagHeadlineEl: HTMLElement;
  private readonly defeatDiagDetailEl: HTMLElement;
  private readonly defeatDiagActionBtn: HTMLButtonElement;
  private readonly mvpBriefingEl: HTMLElement;
  private readonly endingBannerEl: HTMLElement;
  private readonly endingStatsEl: HTMLElement;
  private readonly endingBonusEl: HTMLElement;
  private readonly btnMiniGame: HTMLButtonElement;
  private readonly btnAdAmplify: HTMLButtonElement;
  private readonly btnRematch: HTMLButtonElement;
  private currentDefeatTier: DefeatDiagnosisState['tier'] | null = null;
  private readonly cleanups: Array<() => void> = [];

  constructor(containerEl: HTMLElement, callbacks: VictoryRewardCallbacks) {
    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-result-overlay hidden';
    overlay.dataset.testid = 'match-result-overlay';
    this.overlayEl = overlay;

    const card = document.createElement('div');
    card.className = 'arena-pause-card arena-result-card';

    const title = document.createElement('h2');
    title.className = 'arena-result-title';
    title.dataset.testid = 'match-result-title';

    const summary = document.createElement('p');
    summary.className = 'arena-result-summary';
    summary.dataset.testid = 'match-result-summary';

    const rewards = document.createElement('p');
    rewards.className = 'arena-result-rewards';
    rewards.dataset.testid = 'match-result-rewards';

    const bonusNote = document.createElement('p');
    bonusNote.className = 'arena-result-bonus-note hidden';
    bonusNote.dataset.testid = 'match-result-bonus-note';

    const defeatDiag = document.createElement('div');
    defeatDiag.className = 'defeat-diagnosis-box hidden';
    defeatDiag.dataset.testid = 'defeat-diagnosis-box';
    const defeatDiagHeadline = document.createElement('div');
    defeatDiagHeadline.className = 'defeat-diagnosis-headline';
    defeatDiagHeadline.dataset.testid = 'defeat-diagnosis-headline';
    const defeatDiagDetail = document.createElement('div');
    defeatDiagDetail.className = 'defeat-diagnosis-detail';
    defeatDiagDetail.dataset.testid = 'defeat-diagnosis-detail';
    const defeatDiagBtn = document.createElement('button');
    defeatDiagBtn.type = 'button';
    defeatDiagBtn.className = 'arena-primary-btn defeat-diagnosis-btn';
    defeatDiagBtn.dataset.testid = 'btn-defeat-diagnosis-action';
    const onDefeatDiagAction = () => {
      if (this.currentDefeatTier === 'STRATEGY_MISSING' && callbacks.onOpenFormation) {
        callbacks.onOpenFormation();
      } else if (callbacks.onOpenUpgrade) {
        callbacks.onOpenUpgrade();
      } else {
        callbacks.onOpenCamp();
      }
    };
    defeatDiagBtn.addEventListener('click', onDefeatDiagAction);
    this.cleanups.push(() => defeatDiagBtn.removeEventListener('click', onDefeatDiagAction));
    defeatDiag.append(defeatDiagHeadline, defeatDiagDetail, defeatDiagBtn);

    const mvpBriefing = document.createElement('div');
    mvpBriefing.className = 'mvp-briefing-box hidden';
    mvpBriefing.dataset.testid = 'mvp-briefing-box';
    this.mvpBriefingEl = mvpBriefing;

    const endingBanner = document.createElement('div');
    endingBanner.className = 'arena-ending-banner hidden';
    endingBanner.dataset.testid = 'ending-celebration-banner';
    const endingImg = document.createElement('img');
    endingImg.className = 'arena-ending-thumb';
    endingImg.src = './assets/storyboard/cut1_legend.png';
    endingImg.alt = '사막 원정대 엔딩';
    const endingBody = document.createElement('div');
    endingBody.className = 'arena-ending-body';
    const endingStats = document.createElement('div');
    endingStats.className = 'arena-ending-stats';
    const endingBonus = document.createElement('div');
    endingBonus.className = 'arena-ending-bonus';
    endingBody.append(endingStats, endingBonus);
    endingBanner.append(endingImg, endingBody);

    const specialRow = document.createElement('div');
    specialRow.className = 'arena-pause-actions';

    const btnMini = document.createElement('button');
    btnMini.type = 'button';
    btnMini.className = 'arena-primary-btn arena-minigame-btn hidden';
    btnMini.dataset.testid = 'btn-launch-minigame';

    const btnAd = document.createElement('button');
    btnAd.type = 'button';
    btnAd.className = 'arena-primary-btn arena-jafar-btn hidden';
    btnAd.dataset.testid = 'btn-ad-amplify-reward';

    const onMiniClick = () => callbacks.onLaunchMiniGame();
    const onAdClick = () => callbacks.onAmplifyViaAd();
    btnMini.addEventListener('click', onMiniClick);
    btnAd.addEventListener('click', onAdClick);
    this.cleanups.push(() => {
      btnMini.removeEventListener('click', onMiniClick);
      btnAd.removeEventListener('click', onAdClick);
    });

    specialRow.append(btnMini, btnAd);

    const navActions = document.createElement('div');
    navActions.className = 'arena-pause-actions';

    const campBtn = document.createElement('button');
    campBtn.type = 'button';
    campBtn.className = 'arena-primary-btn';
    campBtn.dataset.testid = 'btn-result-camp';
    campBtn.textContent = '정비소 · 강화';

    const rematchBtn = document.createElement('button');
    rematchBtn.type = 'button';
    rematchBtn.className = 'arena-secondary-btn';
    rematchBtn.dataset.testid = 'btn-rematch';
    rematchBtn.textContent = '다시 대전';

    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'arena-secondary-btn';
    titleBtn.dataset.testid = 'btn-result-title';
    titleBtn.textContent = '타이틀로';

    const onCamp = () => callbacks.onOpenCamp();
    const onRematch = () => callbacks.onRematch();
    const onTitle = () => callbacks.onQuitToTitle();
    campBtn.addEventListener('click', onCamp);
    rematchBtn.addEventListener('click', onRematch);
    titleBtn.addEventListener('click', onTitle);
    this.cleanups.push(() => {
      campBtn.removeEventListener('click', onCamp);
      rematchBtn.removeEventListener('click', onRematch);
      titleBtn.removeEventListener('click', onTitle);
    });

    navActions.append(campBtn, rematchBtn, titleBtn);
    card.append(title, summary, rewards, bonusNote, mvpBriefing, defeatDiag, endingBanner, specialRow, navActions);
    overlay.appendChild(card);
    containerEl.appendChild(overlay);

    this.titleEl = title;
    this.summaryEl = summary;
    this.rewardsEl = rewards;
    this.bonusNoteEl = bonusNote;
    this.defeatDiagEl = defeatDiag;
    this.defeatDiagHeadlineEl = defeatDiagHeadline;
    this.defeatDiagDetailEl = defeatDiagDetail;
    this.defeatDiagActionBtn = defeatDiagBtn;
    this.endingBannerEl = endingBanner;
    this.endingStatsEl = endingStats;
    this.endingBonusEl = endingBonus;
    this.btnMiniGame = btnMini;
    this.btnAdAmplify = btnAd;
    this.btnRematch = rematchBtn;
  }

  public sync(state: VictoryRewardState): void {
    this.overlayEl.classList.toggle('hidden', !state.visible);
    if (!state.visible) return;

    const ending = state.endingCelebration;
    const isEnding = Boolean(state.won && ending?.visible);

    this.titleEl.textContent = isEnding
      ? '🏆 승리! 사막 정복 — 아포피스 신전 제패!'
      : state.won
        ? '승리! 적 대장 마차 파괴!'
        : '패배! 아군 마차 대파';
    this.titleEl.classList.toggle('is-victory', state.won);
    this.titleEl.classList.toggle('is-defeat', !state.won);

    this.endingBannerEl.classList.toggle('hidden', !isEnding);
    if (isEnding && ending) {
      this.endingStatsEl.textContent = `명예의 전당 · 총 ${ending.winsCount}승 · 상생 발동 ${ending.synergyTriggersTotal}회 · 무한 아레나 해금!`;
      this.endingBonusEl.textContent = ending.bonusText;
      this.btnRematch.textContent = `무한 아레나 S${ending.stageCleared + 1} 도전`;
    } else {
      this.btnRematch.textContent = '다시 대전';
    }

    this.summaryEl.textContent = `전투 시간 ${Math.round(state.elapsedMatchSec)}초 · 아군 마차 HP ${Math.ceil(state.playerHp)}/${state.playerMaxHp} · 적 마차 HP ${Math.ceil(state.enemyHp)}/${state.enemyMaxHp}`;

    if (state.baseReward) {
      const r = state.baseReward;
      const chestTxt = r.chestTier ? ` · ${r.chestTier === 'rare' ? '희귀' : '일반'} 상자 +1` : '';
      this.rewardsEl.textContent = `정산 보상: 금화 +${state.totalGoldEarned} · 태엽 +${state.totalGearsEarned} · 강철판 +${r.steelPlates} · 교본 +${r.trainingTomes}${chestTxt}`;
    } else {
      this.rewardsEl.textContent = '';
    }

    if (state.mvpBriefing?.headline) {
      this.mvpBriefingEl.classList.remove('hidden');
      const trophyText = state.unlockedTrophyName ? ` · 🏅 훈장 [${state.unlockedTrophyName}] 해금!` : '';
      this.mvpBriefingEl.textContent = `🏆 결정적 한 수: ${state.mvpBriefing.headline}${trophyText}`;
    } else {
      this.mvpBriefingEl.classList.add('hidden');
    }

    if (!state.won) {
      this.bonusNoteEl.classList.remove('hidden');
      this.bonusNoteEl.textContent = '이탈 방지 가드레일: 패배 시 강제 전면 광고 0회 · 참가 보상 35% 지급';
      const diag = state.defeatDiagnosis;
      if (diag) {
        this.currentDefeatTier = diag.tier;
        this.defeatDiagEl.classList.remove('hidden');
        this.defeatDiagEl.classList.toggle('is-strategy', diag.tier === 'STRATEGY_MISSING');
        this.defeatDiagEl.classList.toggle('is-power', diag.tier === 'POWER_GAP');
        this.defeatDiagHeadlineEl.textContent = diag.headline;
        this.defeatDiagDetailEl.textContent = diag.detail;
        this.defeatDiagActionBtn.textContent = diag.actionLabel;
      } else {
        this.currentDefeatTier = null;
        this.defeatDiagEl.classList.add('hidden');
      }
      this.btnMiniGame.classList.add('hidden');
      this.btnAdAmplify.classList.add('hidden');
      return;
    }

    this.currentDefeatTier = null;
    this.defeatDiagEl.classList.add('hidden');

    if (state.miniGameSummary) {
      this.bonusNoteEl.classList.remove('hidden');
      this.bonusNoteEl.textContent = state.miniGameSummary;
    } else if (state.pendingMiniGameType) {
      this.bonusNoteEl.classList.remove('hidden');
      this.bonusNoteEl.textContent = `랜덤 초대장 도착! [${MINI_GAME_META[state.pendingMiniGameType].name}]으로 보상을 증폭하세요!`;
    } else {
      this.bonusNoteEl.classList.add('hidden');
    }

    const showMiniBtn = Boolean(state.pendingMiniGameType) && !state.miniGameCompleted;
    this.btnMiniGame.classList.toggle('hidden', !showMiniBtn);
    if (showMiniBtn && state.pendingMiniGameType) {
      this.btnMiniGame.textContent = `미니게임 도전 (${MINI_GAME_META[state.pendingMiniGameType].name})`;
    }

    this.btnAdAmplify.classList.remove('hidden');
    this.btnAdAmplify.disabled = state.adAmplified;
    if (state.adAmplified) {
      this.btnAdAmplify.textContent = '자파르 증폭 완료!';
    } else if (state.miniGameCompleted) {
      this.btnAdAmplify.textContent = '자파르 추가 1.5배 증폭 (광고)';
    } else {
      this.btnAdAmplify.textContent = '자파르 전리품 2배 증폭 (광고)';
    }
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
