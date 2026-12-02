import {
  CLOCKWORK_ATTEMPTS,
  CLOCKWORK_SWEET_MAX,
  CLOCKWORK_SWEET_MIN,
  MINI_GAME_META,
  type MiniGameType,
} from '@/data/miniGameData';
import type { MiniGameRuntimeState } from '@/systems/MiniGameManager';

export interface MiniGameModalCallbacks {
  onClockworkStop: () => void;
  onClockworkRetryAd: () => void;
  onSupplyMoveDelta: (delta01: number) => void;
  onSupplySetX: (x01: number) => void;
  onMiragePick: (boxIdx: number) => void;
  onMirageStop: () => void;
  onMirageRescueAd: () => void;
  onClaimAndExit: () => void;
}

/**
 * Interactive 3-Variant Post-Victory Mini-Game Overlay (960 x 396px Zone 2).
 * Uses persistent DOM elements and updates transforms/text cleanly at 60 FPS
 * without detaching interactive buttons!
 */
export class MiniGameModal {
  private readonly overlayEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly ruleEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly claimBtn: HTMLButtonElement;
  private readonly cleanups: Array<() => void> = [];

  // Clockwork DOM
  private readonly clockworkPanel: HTMLElement;
  private readonly needleEl: HTMLElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly retryAdBtn: HTMLButtonElement;

  // Supply Catch DOM
  private readonly supplyPanel: HTMLElement;
  private readonly supplyLane: HTMLElement;
  private readonly supplyWagonEl: HTMLElement;
  private readonly supplyTokenEls = new Map<number, HTMLElement>();

  // Mirage Chest DOM
  private readonly miragePanel: HTMLElement;
  private readonly mirageBoxBtns: HTMLButtonElement[] = [];
  private readonly mirageStopBtn: HTMLButtonElement;
  private readonly mirageRescueBtn: HTMLButtonElement;

  private lastType: MiniGameType | null = null;

  constructor(containerEl: HTMLElement, callbacks: MiniGameModalCallbacks) {
    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-minigame-overlay hidden';
    overlay.dataset.testid = 'minigame-modal';
    this.overlayEl = overlay;

    const card = document.createElement('div');
    card.className = 'mg-card';

    const titleRow = document.createElement('div');
    titleRow.className = 'mg-jafar-head';
    const jafarAvatar = document.createElement('img');
    jafarAvatar.className = 'mg-jafar-portrait';
    jafarAvatar.src = './assets/characters/jafar.png';
    jafarAvatar.alt = '대상인 자파르';
    const title = document.createElement('h2');
    title.className = 'mg-title';
    title.dataset.testid = 'minigame-title';
    titleRow.append(jafarAvatar, title);

    const rule = document.createElement('p');
    rule.className = 'mg-rule';

    const status = document.createElement('div');
    status.className = 'mg-status';
    status.dataset.testid = 'minigame-status';

    // ------------------------------------------------------------------
    // 1. CLOCKWORK CUT
    // ------------------------------------------------------------------
    const cwPanel = document.createElement('div');
    cwPanel.className = 'mg-panel hidden';
    cwPanel.dataset.testid = 'minigame-clockwork';

    const track = document.createElement('div');
    track.className = 'mg-cw-track';
    const sweet = document.createElement('div');
    sweet.className = 'mg-cw-sweet';
    sweet.style.left = `${(CLOCKWORK_SWEET_MIN * 100).toFixed(1)}%`;
    sweet.style.width = `${((CLOCKWORK_SWEET_MAX - CLOCKWORK_SWEET_MIN) * 100).toFixed(1)}%`;
    const needle = document.createElement('div');
    needle.className = 'mg-cw-needle';
    track.append(sweet, needle);

    const cwActions = document.createElement('div');
    cwActions.className = 'mg-actions';
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'arena-primary-btn';
    stopBtn.dataset.testid = 'btn-clockwork-stop';
    stopBtn.textContent = '타이밍 정지!';

    const retryAdBtn = document.createElement('button');
    retryAdBtn.type = 'button';
    retryAdBtn.className = 'arena-secondary-btn hidden';
    retryAdBtn.dataset.testid = 'btn-clockwork-ad-retry';
    retryAdBtn.textContent = '광고로 1회 재도전';

    const onStop = () => callbacks.onClockworkStop();
    const onRetry = () => callbacks.onClockworkRetryAd();
    stopBtn.addEventListener('click', onStop);
    retryAdBtn.addEventListener('click', onRetry);
    this.cleanups.push(() => {
      stopBtn.removeEventListener('click', onStop);
      retryAdBtn.removeEventListener('click', onRetry);
    });
    cwActions.append(stopBtn, retryAdBtn);
    cwPanel.append(track, cwActions);

    // ------------------------------------------------------------------
    // 2. SUPPLY CATCH
    // ------------------------------------------------------------------
    const scPanel = document.createElement('div');
    scPanel.className = 'mg-panel hidden';
    scPanel.dataset.testid = 'minigame-supply';

    const lane = document.createElement('div');
    lane.className = 'mg-supply-lane';
    const wagon = document.createElement('div');
    wagon.className = 'mg-supply-wagon';
    wagon.textContent = '마차';
    lane.appendChild(wagon);

    const onLanePointer = (e: PointerEvent) => {
      const rect = lane.getBoundingClientRect();
      if (rect.width <= 0) return;
      const x01 = (e.clientX - rect.left) / rect.width;
      callbacks.onSupplySetX(x01);
    };
    lane.addEventListener('pointerdown', onLanePointer);
    lane.addEventListener('pointermove', (e) => {
      if (e.buttons === 1) onLanePointer(e);
    });
    this.cleanups.push(() => {
      lane.removeEventListener('pointerdown', onLanePointer);
    });

    const scControls = document.createElement('div');
    scControls.className = 'mg-actions';
    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'arena-secondary-btn';
    leftBtn.dataset.testid = 'btn-supply-left';
    leftBtn.textContent = '◀ 좌측 이동';
    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'arena-secondary-btn';
    rightBtn.dataset.testid = 'btn-supply-right';
    rightBtn.textContent = '우측 이동 ▶';

    const onLeft = () => callbacks.onSupplyMoveDelta(-0.14);
    const onRight = () => callbacks.onSupplyMoveDelta(0.14);
    leftBtn.addEventListener('click', onLeft);
    rightBtn.addEventListener('click', onRight);
    this.cleanups.push(() => {
      leftBtn.removeEventListener('click', onLeft);
      rightBtn.removeEventListener('click', onRight);
    });
    scControls.append(leftBtn, rightBtn);
    scPanel.append(lane, scControls);

    // ------------------------------------------------------------------
    // 3. MIRAGE CHEST
    // ------------------------------------------------------------------
    const mcPanel = document.createElement('div');
    mcPanel.className = 'mg-panel hidden';
    mcPanel.dataset.testid = 'minigame-mirage';

    const boxRow = document.createElement('div');
    boxRow.className = 'mg-mirage-boxes';
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mg-mirage-box';
      b.dataset.testid = `btn-mirage-box-${i}`;
      b.textContent = `신기루 상자 ${i + 1}`;
      const onPick = () => callbacks.onMiragePick(i);
      b.addEventListener('click', onPick);
      this.cleanups.push(() => b.removeEventListener('click', onPick));
      this.mirageBoxBtns.push(b);
      boxRow.appendChild(b);
    }

    const mcActions = document.createElement('div');
    mcActions.className = 'mg-actions';
    const mcStopBtn = document.createElement('button');
    mcStopBtn.type = 'button';
    mcStopBtn.className = 'arena-secondary-btn';
    mcStopBtn.dataset.testid = 'btn-mirage-stop';
    mcStopBtn.textContent = '안전 정산';

    const mcRescueBtn = document.createElement('button');
    mcRescueBtn.type = 'button';
    mcRescueBtn.className = 'arena-primary-btn arena-jafar-btn hidden';
    mcRescueBtn.dataset.testid = 'btn-mirage-ad-rescue';
    mcRescueBtn.textContent = '광고로 보상 전액 보존';

    const onMcStop = () => callbacks.onMirageStop();
    const onMcRescue = () => callbacks.onMirageRescueAd();
    mcStopBtn.addEventListener('click', onMcStop);
    mcRescueBtn.addEventListener('click', onMcRescue);
    this.cleanups.push(() => {
      mcStopBtn.removeEventListener('click', onMcStop);
      mcRescueBtn.removeEventListener('click', onMcRescue);
    });
    mcActions.append(mcStopBtn, mcRescueBtn);
    mcPanel.append(boxRow, mcActions);

    // ------------------------------------------------------------------
    // Shared Claim Button
    // ------------------------------------------------------------------
    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.className = 'arena-primary-btn hidden';
    claimBtn.dataset.testid = 'btn-minigame-claim';
    claimBtn.textContent = '보상 수령 및 정산 화면으로';
    const onClaim = () => callbacks.onClaimAndExit();
    claimBtn.addEventListener('click', onClaim);
    this.cleanups.push(() => claimBtn.removeEventListener('click', onClaim));

    card.append(titleRow, rule, status, cwPanel, scPanel, mcPanel, claimBtn);
    overlay.appendChild(card);
    containerEl.appendChild(overlay);

    this.titleEl = title;
    this.ruleEl = rule;
    this.statusEl = status;
    this.claimBtn = claimBtn;
    this.clockworkPanel = cwPanel;
    this.needleEl = needle;
    this.stopBtn = stopBtn;
    this.retryAdBtn = retryAdBtn;
    this.supplyPanel = scPanel;
    this.supplyLane = lane;
    this.supplyWagonEl = wagon;
    this.miragePanel = mcPanel;
    this.mirageStopBtn = mcStopBtn;
    this.mirageRescueBtn = mcRescueBtn;
  }

  public sync(visible: boolean, st: Readonly<MiniGameRuntimeState>): void {
    this.overlayEl.classList.toggle('hidden', !visible);
    if (!visible) return;

    if (st.type !== this.lastType) {
      this.lastType = st.type;
      this.titleEl.textContent = MINI_GAME_META[st.type].name;
      this.ruleEl.textContent = MINI_GAME_META[st.type].ruleDesc;
      this.clockworkPanel.classList.toggle('hidden', st.type !== 'CLOCKWORK_CUT');
      this.supplyPanel.classList.toggle('hidden', st.type !== 'SUPPLY_CATCH');
      this.miragePanel.classList.toggle('hidden', st.type !== 'MIRAGE_CHEST');
      this.clearSupplyTokenElements();
    }

    this.claimBtn.classList.toggle('hidden', !st.finished);

    if (st.type === 'CLOCKWORK_CUT') {
      this.needleEl.style.left = `${(st.needlePos01 * 100).toFixed(1)}%`;
      this.stopBtn.disabled = st.finished;
      this.retryAdBtn.classList.toggle(
        'hidden',
        !(st.finished && st.adRetryAvailable && st.hits < CLOCKWORK_ATTEMPTS)
      );
      this.statusEl.textContent = st.finished && st.result
        ? st.result.summary
        : `시도 ${st.attemptsUsed}/${CLOCKWORK_ATTEMPTS} · 성공 ${st.hits}회`;
      return;
    }

    if (st.type === 'SUPPLY_CATCH') {
      this.supplyWagonEl.style.left = `${(st.wagonX01 * 100).toFixed(1)}%`;
      this.syncSupplyTokens(st);
      this.statusEl.textContent = st.finished && st.result
        ? st.result.summary
        : `남은 시간 ${st.supplyRemainSec.toFixed(1)}s · 금화 +${st.caughtGold} · 태엽 +${st.caughtGears} · 상자 ${st.caughtChests} · 폭탄 ${st.bombHits}`;
      return;
    }

    // MIRAGE_CHEST
    for (let i = 0; i < this.mirageBoxBtns.length; i++) {
      this.mirageBoxBtns[i].disabled = st.finished;
    }
    this.mirageStopBtn.classList.toggle('hidden', st.finished || st.mirageStage === 0);
    this.mirageRescueBtn.classList.toggle(
      'hidden',
      !(st.mirageBusted && !st.mirageAdRescued)
    );
    this.statusEl.textContent = st.finished && st.result
      ? st.result.summary
      : `현재 단계 ${st.mirageStage}/3 · ${st.mirageLastPickDesc}`;
  }

  private clearSupplyTokenElements(): void {
    this.supplyTokenEls.forEach((el) => el.remove());
    this.supplyTokenEls.clear();
  }

  private syncSupplyTokens(st: Readonly<MiniGameRuntimeState>): void {
    for (let i = 0; i < st.tokens.length; i++) {
      const tok = st.tokens[i];
      let el = this.supplyTokenEls.get(tok.id);
      if (tok.collected) {
        if (el) {
          el.remove();
          this.supplyTokenEls.delete(tok.id);
        }
        continue;
      }
      if (!el) {
        el = document.createElement('span');
        el.className = `mg-supply-token mg-tok-${tok.kind.toLowerCase()}`;
        el.textContent =
          tok.kind === 'GOLD'
            ? '금화'
            : tok.kind === 'GEAR'
              ? '태엽'
              : tok.kind === 'CHEST'
                ? '상자'
                : '폭탄';
        this.supplyLane.appendChild(el);
        this.supplyTokenEls.set(tok.id, el);
      }
      el.style.left = `${(tok.x01 * 100).toFixed(1)}%`;
      el.style.top = `${(tok.y01 * 100).toFixed(1)}%`;
    }
  }

  public destroy(): void {
    this.clearSupplyTokenElements();
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
