import {
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_ORDER,
  ELEMENT_SYNERGY_PAIRS,
  SYNERGY_LINK_SPECS,
  computeSynergyLinkTier,
  computeSynergyScale,
} from '@/data/rosterSynergyData';
import type { ArenaSaveStateV3 } from '@/data/saveStore';
import { CHARACTER_DISPLAY_META } from '@/data/upgradeItemData';
import { computeWuXingDeckPreview } from '@/systems/SynergySystem';

export type ManualTabId = 'HUD' | 'TACTICS' | 'STRATEGY';

export interface GameManualCallbacks {
  onClose?: () => void;
}

/**
 * 3-Tab Visual Game Manual & Wu Xing Strategy Guide Modal (`844×390` Zero-Scroll).
 * Consolidates HUD/Touch Controls, Tactical Stances, and the migrated Wu Xing Codex.
 */
export class GameManualModal {
  private readonly overlayEl: HTMLElement;
  private readonly tabButtons = new Map<ManualTabId, HTMLButtonElement>();
  private readonly bodyEl: HTMLElement;
  private activeTab: ManualTabId = 'HUD';
  private lastState: ArenaSaveStateV3 | null = null;
  private readonly cleanups: Array<() => void> = [];

  constructor(containerEl: HTMLElement, callbacks?: GameManualCallbacks) {
    const overlay = document.createElement('div');
    overlay.className = 'arena-overlay arena-manual-overlay hidden';
    overlay.dataset.testid = 'game-manual-modal';
    this.overlayEl = overlay;

    const card = document.createElement('div');
    card.className = 'manual-modal-shell';

    const header = document.createElement('div');
    header.className = 'manual-header';

    const title = document.createElement('h2');
    title.className = 'manual-title';
    title.textContent = '📖 사막 캐러밴 호위대 · 게임 사용설명서';

    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'manual-tabs';

    const addTab = (id: ManualTabId, testId: string, label: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'manual-tab-btn';
      btn.dataset.testid = testId;
      btn.textContent = label;
      const onClick = () => {
        this.activeTab = id;
        this.renderBody();
      };
      btn.addEventListener('click', onClick);
      this.cleanups.push(() => btn.removeEventListener('click', onClick));
      this.tabButtons.set(id, btn);
      tabsWrap.appendChild(btn);
    };

    addTab('HUD', 'manual-tab-hud', '1. 전장 HUD · 조작');
    addTab('TACTICS', 'manual-tab-tactics', '2. 전술 명령');
    addTab('STRATEGY', 'manual-tab-strategy', '3. 정비 · 오행 도감');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'arena-secondary-btn manual-close-btn';
    closeBtn.dataset.testid = 'btn-close-manual';
    closeBtn.textContent = '닫기';
    const onClose = () => {
      this.setVisible(false);
      callbacks?.onClose?.();
    };
    closeBtn.addEventListener('click', onClose);
    this.cleanups.push(() => closeBtn.removeEventListener('click', onClose));

    const onBackdrop = (e: MouseEvent) => {
      if (e.target === overlay) onClose();
    };
    overlay.addEventListener('click', onBackdrop);
    this.cleanups.push(() => overlay.removeEventListener('click', onBackdrop));

    header.append(title, tabsWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'manual-body';
    body.dataset.testid = 'manual-body';
    this.bodyEl = body;

    card.append(header, body);
    overlay.appendChild(card);
    containerEl.appendChild(overlay);
  }

  public setVisible(visible: boolean, state?: ArenaSaveStateV3): void {
    if (state) this.lastState = state;
    this.overlayEl.classList.toggle('hidden', !visible);
    if (visible) {
      this.renderBody();
    }
  }

  public setActiveTab(tab: ManualTabId): void {
    this.activeTab = tab;
    if (!this.overlayEl.classList.contains('hidden')) {
      this.renderBody();
    }
  }

  public isVisible(): boolean {
    return !this.overlayEl.classList.contains('hidden');
  }

  private renderBody(): void {
    this.tabButtons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === this.activeTab);
    });
    this.bodyEl.innerHTML = '';

    if (this.activeTab === 'HUD') {
      this.bodyEl.innerHTML = `
        <div class="manual-grid-2">
          <div class="manual-card">
            <div class="manual-card-title">⚔ 4:4 호위 대칭 전장 HUD</div>
            <svg class="manual-diagram-svg" viewBox="0 0 260 110" aria-hidden="true">
              <rect x="6" y="8" width="112" height="22" rx="6" fill="rgba(250,204,21,0.18)" stroke="#facc15" stroke-width="1.4"/>
              <circle cx="20" cy="19" r="8" fill="#f97316"/>
              <text x="34" y="22" fill="#fef08a" font-size="9" font-weight="700">카심☀ + 아군 마차</text>
              <rect x="142" y="8" width="112" height="22" rx="6" fill="rgba(239,68,68,0.18)" stroke="#ef4444" stroke-width="1.4"/>
              <text x="150" y="22" fill="#fecaca" font-size="9" font-weight="700">적 마차 + 코어🛡</text>
              <circle cx="240" cy="19" r="8" fill="#ef4444"/>
              <text x="130" y="23" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="800">90s</text>
              <g transform="translate(8,38)">
                <rect x="0" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="12" y="13" text-anchor="middle" fill="#e2e8f0" font-size="8">호1</text>
                <rect x="28" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="40" y="13" text-anchor="middle" fill="#e2e8f0" font-size="8">호2</text>
                <rect x="56" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="68" y="13" text-anchor="middle" fill="#e2e8f0" font-size="8">호3</text>
                <rect x="84" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#38bdf8"/><text x="96" y="13" text-anchor="middle" fill="#e2e8f0" font-size="8">호4</text>
              </g>
              <g transform="translate(144,38)">
                <rect x="0" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#f87171"/><text x="12" y="13" text-anchor="middle" fill="#fecaca" font-size="8">적1</text>
                <rect x="28" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#f87171"/><text x="40" y="13" text-anchor="middle" fill="#fecaca" font-size="8">적2</text>
                <rect x="56" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#f87171"/><text x="68" y="13" text-anchor="middle" fill="#fecaca" font-size="8">적3</text>
                <rect x="84" y="0" width="24" height="20" rx="4" fill="#1e293b" stroke="#f87171"/><text x="96" y="13" text-anchor="middle" fill="#fecaca" font-size="8">적4</text>
              </g>
              <rect x="6" y="72" width="76" height="28" rx="6" fill="rgba(56,189,248,0.16)" stroke="#38bdf8"/>
              <text x="44" y="89" text-anchor="middle" fill="#bae6fd" font-size="9" font-weight="700">🕹 수동 전환</text>
              <rect x="92" y="72" width="76" height="28" rx="6" fill="rgba(239,68,68,0.18)" stroke="#f87171"/>
              <text x="130" y="89" text-anchor="middle" fill="#fecaca" font-size="9" font-weight="700">🎯 일점사 링</text>
              <rect x="178" y="72" width="76" height="28" rx="6" fill="rgba(250,204,21,0.18)" stroke="#facc15"/>
              <text x="216" y="89" text-anchor="middle" fill="#fef08a" font-size="9" font-weight="700">☀ 오행진</text>
            </svg>
            <p class="manual-desc">대장 카심은 아군 마차 HP 바에 통합되며, 하단은 <b>아군 호위 4인 vs 적 호위 4인</b>으로 대칭 표시됩니다.</p>
          </div>
          <div class="manual-card">
            <div class="manual-card-title">🕹 터치 수동 조향 & 일점사(3중 시선)</div>
            <ul class="manual-list">
              <li><b>터치 개입</b>: 자동 주행 중 화면을 터치하면 하단에 <b>[🕹 수동 전환]</b>이 떠오릅니다. 탭하면 즉시 좌측 조이스틱이 활성화됩니다.</li>
              <li><b>일점사</b>: 발동 시 타겟 위 <b>붉은 픽셀 조준선</b>·전원 수렴 <b>붉은 광선</b>·<b>일점사!</b> 배지가 뜨며 버튼 외곽 링으로 남은 지속시간을 확인합니다.</li>
              <li><b>포탑 순환</b>: <b>작살 ↔ 레이저 ↔ 박격</b> 순환 교체 시 상생 연쇄 사격이 발동됩니다.</li>
            </ul>
          </div>
        </div>
      `;
      return;
    }

    if (this.activeTab === 'TACTICS') {
      this.bodyEl.innerHTML = `
        <div class="manual-grid-3">
          <div class="manual-card is-tactic">
            <div class="manual-card-title" style="color:#f87171">⚔ 돌격 (CHARGE)</div>
            <svg class="manual-tactic-svg" viewBox="0 0 140 72" aria-hidden="true">
              <rect x="12" y="24" width="26" height="22" rx="4" fill="#c27d38" stroke="#fef08a"/>
              <circle cx="52" cy="20" r="6" fill="#e53935"/><circle cx="52" cy="50" r="6" fill="#64748b"/>
              <path d="M44 35 H108" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>
              <polygon points="116,35 104,28 104,42" fill="#ef4444"/>
              <rect x="116" y="24" width="16" height="22" rx="3" fill="#7f1d1d" stroke="#fca5a5"/>
            </svg>
            <p class="manual-desc"><b>돌파·공격형</b>: 전위와 기습 대원이 적 마차 방향으로 전진 돌격(+이속 버스트)해 코어를 압박합니다.</p>
          </div>
          <div class="manual-card is-tactic">
            <div class="manual-card-title" style="color:#38bdf8">🛡 호위 (ESCORT)</div>
            <svg class="manual-tactic-svg" viewBox="0 0 140 72" aria-hidden="true">
              <circle cx="70" cy="36" r="26" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-dasharray="4 3"/>
              <rect x="57" y="25" width="26" height="22" rx="4" fill="#c27d38" stroke="#fef08a"/>
              <circle cx="70" cy="12" r="5" fill="#43a047"/><circle cx="94" cy="36" r="5" fill="#e53935"/>
              <circle cx="70" cy="60" r="5" fill="#8e24aa"/><circle cx="46" cy="36" r="5" fill="#fdd835"/>
            </svg>
            <p class="manual-desc"><b>밀착 방어형</b>: 4인 호위대가 아군 마차 반경 95px 안쪽으로 집결해 암살 위협과 보스 충격을 막습니다.</p>
          </div>
          <div class="manual-card is-tactic">
            <div class="manual-card-title" style="color:#4ade80">🌪 산개 (SPREAD)</div>
            <svg class="manual-tactic-svg" viewBox="0 0 140 72" aria-hidden="true">
              <rect x="57" y="25" width="26" height="22" rx="4" fill="#c27d38" stroke="#fef08a"/>
              <path d="M70 25 L42 10 M70 25 L98 10 M70 47 L42 62 M70 47 L98 62" stroke="#4ade80" stroke-width="2" stroke-dasharray="3 2"/>
              <circle cx="38" cy="10" r="5" fill="#43a047"/><circle cx="102" cy="10" r="5" fill="#14b8a6"/>
              <circle cx="38" cy="62" r="5" fill="#8e24aa"/><circle cx="102" cy="62" r="5" fill="#0ea5e9"/>
            </svg>
            <p class="manual-desc"><b>측면 회피형</b>: 원거리·지원 대원을 상하 측면으로 넓게 벌려 박격포·충격파 광역 피해를 회피합니다.</p>
          </div>
        </div>
      `;
      return;
    }

    // Tab 3: Strategy, Radar Guide & Migrated Wu Xing Codex
    const s = this.lastState;
    const preview = s ? computeWuXingDeckPreview(s.activeSquadIds) : null;

    const codexWrap = document.createElement('div');
    codexWrap.className = 'manual-strategy-wrap';
    codexWrap.dataset.testid = 'camp-synergy-codex';

    const topGuide = document.createElement('div');
    topGuide.className = 'manual-banner';
    topGuide.innerHTML =
      '📊 <b>편성 5축 방사선 그래프</b>(금색 점선=교체 예상 · <b style="color:#4ade80">▲상승</b>/<b style="color:#f87171">▼하락</b>) &amp; <b>강화 게이지</b>(연두색=강화 후 증가량) · 5/5 오행 공명 ATK+18%/SPD+12%';

    const counterRow = document.createElement('div');
    counterRow.className = 'camp-counter-matrix manual-counter-row';
    for (const attacker of ELEMENT_ORDER) {
      const aMeta = ELEMENT_META[attacker];
      const dMeta = ELEMENT_META[ELEMENT_COUNTER_MAP[attacker]];
      const pill = document.createElement('div');
      pill.className = 'camp-counter-pill';
      pill.innerHTML = `<span style="color:${aMeta.colorHex}">${aMeta.icon}${aMeta.name}</span> ▶ <span style="color:${dMeta.colorHex}">${dMeta.icon}${dMeta.name}</span> <b>+38%</b>`;
      counterRow.appendChild(pill);
    }

    const pairGrid = document.createElement('div');
    pairGrid.className = 'manual-codex-grid';
    for (const pair of ELEMENT_SYNERGY_PAIRS) {
      const active = preview ? preview.activePairs[pair.id] : false;
      const card = document.createElement('div');
      card.className = active ? 'camp-syn-card is-active' : 'camp-syn-card';
      card.style.borderColor = pair.colorHex;
      card.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${pair.colorHex}">${pair.name}</strong>
          <span>${active ? '활성' : '대기'}</span>
        </div>
        <div class="camp-syn-desc">${pair.effectA} · ${pair.effectB}</div>
      `;
      pairGrid.appendChild(card);
    }

    const linkGrid = document.createElement('div');
    linkGrid.className = 'manual-codex-grid is-links';
    for (const link of SYNERGY_LINK_SPECS) {
      const tier = s ? computeSynergyLinkTier(s.starTiers[link.from], s.starTiers[link.to]) : 1;
      const scalePct = Math.round(computeSynergyScale(tier) * 100);
      const fromName = CHARACTER_DISPLAY_META[link.from].name;
      const toName = CHARACTER_DISPLAY_META[link.to].name;
      const card = document.createElement('div');
      card.className = 'camp-syn-card is-compact';
      card.style.borderColor = link.colorHex;
      card.innerHTML = `
        <div class="camp-syn-head">
          <strong style="color:${link.colorHex}">${link.name}</strong>
          <span data-testid="codex-tier-${link.id}">Tier ${tier} (${scalePct}%)</span>
        </div>
        <div class="camp-syn-desc">${fromName}→${toName}: ${link.baseEffectDesc}</div>
      `;
      linkGrid.appendChild(card);
    }

    codexWrap.append(topGuide, counterRow, pairGrid, linkGrid);
    this.bodyEl.appendChild(codexWrap);
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
