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

export interface ManualCardSpec {
  readonly title: string;
  readonly tag: string;
  readonly accentColor?: string;
  readonly visualHtml: string;
  readonly pointsHtml?: string;
}

export interface ManualScreenSpec {
  readonly tab: ManualTabId;
  readonly testId?: string;
  readonly leadBannerHtml: string;
  readonly cards: readonly [ManualCardSpec, ManualCardSpec, ManualCardSpec];
}

export interface GameManualCallbacks {
  onClose?: () => void;
}

/**
 * Pure builder for all 3 unified Game Manual screens.
 * Every tab uses the exact same 2-tier layout: [1-Line Lead Banner] + [3 Equal Cards].
 */
export function buildManualTabScreenSpec(
  tab: ManualTabId,
  state: ArenaSaveStateV3 | null
): ManualScreenSpec {
  if (tab === 'HUD') {
    return {
      tab: 'HUD',
      leadBannerHtml:
        '🎯 <b>승리 목표</b>: 자동 주행하는 아군 마차를 호위하며 적 마차 코어를 먼저 격파하세요!',
      cards: [
        {
          title: '① 상단 4:4 전황 HUD',
          tag: '대칭 전황',
          accentColor: '#facc15',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 260 104" aria-hidden="true">
              <rect x="4" y="8" width="108" height="28" rx="7" fill="rgba(250,204,21,0.16)" stroke="#facc15" stroke-width="1.5"/>
              <circle cx="20" cy="22" r="9" fill="#f97316"/>
              <text x="66" y="26" text-anchor="middle" fill="#fef08a" font-size="11" font-weight="800">카심☀+마차</text>
              <text x="130" y="26" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="900">90s</text>
              <rect x="148" y="8" width="108" height="28" rx="7" fill="rgba(239,68,68,0.16)" stroke="#f87171" stroke-width="1.5"/>
              <text x="194" y="26" text-anchor="middle" fill="#fecaca" font-size="11" font-weight="800">적 마차+코어</text>
              <circle cx="240" cy="22" r="9" fill="#ef4444"/>
              <g transform="translate(4,50)">
                <rect x="0" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/>
                <rect x="28" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/>
                <rect x="56" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/>
                <rect x="84" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/>
                <text x="54.5" y="42" text-anchor="middle" fill="#bae6fd" font-size="11.5" font-weight="800">아군 호위 4인</text>
              </g>
              <text x="130" y="67" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="900">VS</text>
              <g transform="translate(147,50)">
                <rect x="0" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#f87171" stroke-width="1.2"/>
                <rect x="28" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#f87171" stroke-width="1.2"/>
                <rect x="56" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#f87171" stroke-width="1.2"/>
                <rect x="84" y="0" width="25" height="26" rx="5" fill="#1e293b" stroke="#f87171" stroke-width="1.2"/>
                <text x="54.5" y="42" text-anchor="middle" fill="#fecaca" font-size="11.5" font-weight="800">적 호위 4인</text>
              </g>
            </svg>
          `,
          pointsHtml:
            '대장 카심은 좌상단 마차 체력바에, 적 약점 코어는 우상단 체력바에 통합 표시됩니다.',
        },
        {
          title: '② 즉시 수동 조향',
          tag: '1단계 터치',
          accentColor: '#38bdf8',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 260 104" aria-hidden="true">
              <rect x="6" y="8" width="112" height="86" rx="10" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-dasharray="4 3" stroke-width="1.4"/>
              <text x="62" y="28" text-anchor="middle" fill="#e0f2fe" font-size="11.5" font-weight="800">전장 빈 곳</text>
              <text x="62" y="45" text-anchor="middle" fill="#bae6fd" font-size="11" font-weight="700">터치 · 드래그</text>
              <circle cx="62" cy="70" r="16" fill="rgba(15,23,42,0.85)" stroke="#facc15" stroke-width="1.8"/>
              <circle cx="69" cy="68" r="6" fill="#facc15"/>
              <path d="M122 50 H142" stroke="#facc15" stroke-width="2.5" stroke-linecap="round"/>
              <polygon points="148,50 139,44 139,56" fill="#facc15"/>
              <rect x="152" y="16" width="102" height="32" rx="8" fill="rgba(194,65,12,0.78)" stroke="#fb923c" stroke-width="1.6"/>
              <text x="203" y="36" text-anchor="middle" fill="#fff7ed" font-size="12" font-weight="900">🕹 수동 중</text>
              <text x="203" y="68" text-anchor="middle" fill="#fde68a" font-size="11" font-weight="800">탭하면 자동 복귀</text>
              <text x="203" y="84" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700">(상시 수동 조이스틱)</text>
            </svg>
          `,
          pointsHtml:
            '전장 빈 곳을 <b>터치·드래그하면 즉시 수동 조이스틱</b>이 켜지며, <b>[🕹 수동 중]</b>을 탭하면 자동 복귀합니다.',
        },
        {
          title: '③ 우측 3대 전술 스킬',
          tag: '연쇄·집중',
          accentColor: '#fb923c',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 260 104" aria-hidden="true">
              <g transform="translate(46,48)">
                <circle cx="0" cy="0" r="28" fill="rgba(30,41,59,0.92)" stroke="#38bdf8" stroke-width="2.4"/>
                <text x="0" y="-2" text-anchor="middle" fill="#fef08a" font-size="12" font-weight="900">포탑</text>
                <text x="0" y="13" text-anchor="middle" fill="#bae6fd" font-size="11" font-weight="700">교체</text>
                <text x="0" y="45" text-anchor="middle" fill="#e2e8f0" font-size="11" font-weight="800">상생 연쇄</text>
              </g>
              <g transform="translate(130,48)">
                <circle cx="0" cy="0" r="28" fill="rgba(30,41,59,0.92)" stroke="#ef4444" stroke-width="2.4"/>
                <text x="0" y="-2" text-anchor="middle" fill="#fef08a" font-size="12" font-weight="900">일점사</text>
                <text x="0" y="13" text-anchor="middle" fill="#fecaca" font-size="11" font-weight="700">조준</text>
                <text x="0" y="45" text-anchor="middle" fill="#e2e8f0" font-size="11" font-weight="800">표적 집중</text>
              </g>
              <g transform="translate(214,48)">
                <circle cx="0" cy="0" r="28" fill="rgba(30,41,59,0.92)" stroke="#facc15" stroke-width="2.4"/>
                <text x="0" y="-2" text-anchor="middle" fill="#fef08a" font-size="12" font-weight="900">오행진</text>
                <text x="0" y="13" text-anchor="middle" fill="#fde68a" font-size="11" font-weight="700">100%</text>
                <text x="0" y="45" text-anchor="middle" fill="#e2e8f0" font-size="11" font-weight="800">진형 폭주</text>
              </g>
            </svg>
          `,
          pointsHtml:
            '<b>포탑</b> 교체로 상생 연쇄 사격 · <b>일점사</b>로 표적 집중 공격 · 100% 충전 시 <b>오행진</b>을 발동합니다.',
        },
      ],
    };
  }

  if (tab === 'TACTICS') {
    return {
      tab: 'TACTICS',
      leadBannerHtml:
        '⚡ <b>진형 명령</b>: 전장 좌측 하단 3개 버튼으로 호위대 대형을 전황에 맞춰 즉시 전환합니다.',
      cards: [
        {
          title: '① ⚔ 돌격 (CHARGE)',
          tag: '코어 압박',
          accentColor: '#f87171',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 220 96" aria-hidden="true">
              <rect x="14" y="30" width="38" height="34" rx="6" fill="#c27d38" stroke="#fef08a" stroke-width="1.6"/>
              <text x="33" y="51" text-anchor="middle" fill="#fff7ed" font-size="11" font-weight="900">아군</text>
              <circle cx="72" cy="24" r="8" fill="#e53935"/>
              <circle cx="72" cy="70" r="8" fill="#64748b"/>
              <path d="M60 47 H156" stroke="#ef4444" stroke-width="4" stroke-linecap="round"/>
              <polygon points="170,47 152,37 152,57" fill="#ef4444"/>
              <rect x="174" y="30" width="32" height="34" rx="6" fill="#7f1d1d" stroke="#fca5a5" stroke-width="1.6"/>
              <text x="190" y="51" text-anchor="middle" fill="#fee2e2" font-size="11" font-weight="900">적</text>
            </svg>
          `,
          pointsHtml:
            '<b>돌파·공격형</b>: 전위·기습 대원이 적 마차 방향으로 고속 전진(+이속 버스트)해 코어를 압박합니다.',
        },
        {
          title: '② 🛡 호위 (ESCORT)',
          tag: '밀착 방어',
          accentColor: '#38bdf8',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 220 96" aria-hidden="true">
              <circle cx="110" cy="48" r="38" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-dasharray="5 3" stroke-width="1.8"/>
              <rect x="88" y="32" width="44" height="32" rx="6" fill="#c27d38" stroke="#fef08a" stroke-width="1.6"/>
              <text x="110" y="52" text-anchor="middle" fill="#fff7ed" font-size="11" font-weight="900">마차</text>
              <circle cx="110" cy="11" r="7.5" fill="#43a047" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="148" cy="48" r="7.5" fill="#e53935" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="110" cy="85" r="7.5" fill="#8e24aa" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="72" cy="48" r="7.5" fill="#fdd835" stroke="#1e293b" stroke-width="1"/>
            </svg>
          `,
          pointsHtml:
            '<b>밀착 방어형</b>: 호위대 4인이 아군 마차 반경 95px 안으로 집결해 기습과 보스 돌진을 막습니다.',
        },
        {
          title: '③ 🌀 산개 (SPREAD)',
          tag: '광역 회피',
          accentColor: '#4ade80',
          visualHtml: `
            <svg class="manual-diagram-svg" viewBox="0 0 220 96" aria-hidden="true">
              <path d="M110 48 L48 16 M110 48 L172 16 M110 48 L48 80 M110 48 L172 80" stroke="#4ade80" stroke-width="2.5" stroke-dasharray="4 3"/>
              <rect x="88" y="32" width="44" height="32" rx="6" fill="#c27d38" stroke="#fef08a" stroke-width="1.6"/>
              <text x="110" y="52" text-anchor="middle" fill="#fff7ed" font-size="11" font-weight="900">마차</text>
              <circle cx="44" cy="15" r="8" fill="#43a047" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="176" cy="15" r="8" fill="#14b8a6" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="44" cy="81" r="8" fill="#8e24aa" stroke="#e2e8f0" stroke-width="1"/>
              <circle cx="176" cy="81" r="8" fill="#0ea5e9" stroke="#e2e8f0" stroke-width="1"/>
            </svg>
          `,
          pointsHtml:
            '<b>측면 회피형</b>: 원거리·지원 대원을 상하 측면으로 넓게 벌려 박격포·충격파 광역 피해를 피합니다.',
        },
      ],
    };
  }

  // Tab 3: STRATEGY (Migrated Wu Xing Codex + Telemetry Guide in Unified 3-Column Card Template)
  const preview = state ? computeWuXingDeckPreview(state.activeSquadIds) : null;

  const counterRowsHtml = ELEMENT_ORDER.map((attacker) => {
    const aMeta = ELEMENT_META[attacker];
    const dMeta = ELEMENT_META[ELEMENT_COUNTER_MAP[attacker]];
    return `
      <div class="manual-counter-item">
        <span class="manual-counter-pair">
          <span style="color:${aMeta.colorHex}">${aMeta.icon} ${aMeta.name}</span>
          <span class="manual-counter-arrow">▶</span>
          <span style="color:${dMeta.colorHex}">${dMeta.icon} ${dMeta.name}</span>
        </span>
        <strong class="manual-counter-bonus">+38%</strong>
      </div>
    `;
  }).join('');

  const pairRowsHtml = ELEMENT_SYNERGY_PAIRS.map((pair) => {
    const active = preview ? preview.activePairs[pair.id] : false;
    return `
      <div class="manual-row-item ${active ? 'is-active' : ''}" style="border-left-color:${pair.colorHex}">
        <div class="manual-row-head">
          <strong style="color:${pair.colorHex}">${pair.name}</strong>
          <span class="manual-status-pill ${active ? 'is-active' : ''}">${active ? '활성' : '대기'}</span>
        </div>
        <div class="manual-row-desc">${pair.effectA} · ${pair.effectB}</div>
      </div>
    `;
  }).join('');

  const linkRowsHtml = SYNERGY_LINK_SPECS.map((link) => {
    const tier = state
      ? computeSynergyLinkTier(state.starTiers[link.from], state.starTiers[link.to])
      : 1;
    const scalePct = Math.round(computeSynergyScale(tier) * 100);
    const fromName = CHARACTER_DISPLAY_META[link.from].name;
    const toName = CHARACTER_DISPLAY_META[link.to].name;
    return `
      <div class="manual-row-item is-link" style="border-left-color:${link.colorHex}">
        <div class="manual-row-head">
          <strong style="color:${link.colorHex}">${link.name} (${fromName}→${toName})</strong>
          <span class="manual-tier-pill" data-testid="codex-tier-${link.id}">Tier ${tier} (${scalePct}%)</span>
        </div>
        <div class="manual-row-desc">${link.baseEffectDesc}</div>
      </div>
    `;
  }).join('');

  return {
    tab: 'STRATEGY',
    testId: 'camp-synergy-codex',
    leadBannerHtml:
      '☀ <b>오행 5원소 편성</b> 시 공격 <b>+18%</b> · 이속 <b>+12%</b>! 적 코어 상극 속성으로 <b>+38%</b> 추가 피해!',
    cards: [
      {
        title: '① 오행 상극 · 정비 지표',
        tag: '약점 +38%',
        accentColor: '#facc15',
        visualHtml: `<div class="manual-row-list manual-counter-list">${counterRowsHtml}</div>`,
        pointsHtml:
          '📊 <b>방사선 그래프</b>: 회색=현재 · 금색=교체 예상(<b style="color:#4ade80">▲</b>/<b style="color:#f87171">▼</b>)<br/>📈 <b>강화 게이지</b>: 연두색=강화 시 증가량',
      },
      {
        title: '② 5대 원소 상생',
        tag: '조합 활성',
        accentColor: '#38bdf8',
        visualHtml: `<div class="manual-row-list">${pairRowsHtml}</div>`,
      },
      {
        title: '③ 5대 영웅 협동 링크',
        tag: '성급 ★ 비례',
        accentColor: '#c084fc',
        visualHtml: `<div class="manual-row-list">${linkRowsHtml}</div>`,
      },
    ],
  };
}

/**
 * Renders any ManualScreenSpec into the unified 2-tier HTML layout.
 */
export function renderManualScreenHtml(spec: ManualScreenSpec): string {
  const testIdAttr = spec.testId ? ` data-testid="${spec.testId}"` : '';
  const cardsHtml = spec.cards
    .map((card) => {
      const accentStyle = card.accentColor ? ` style="--manual-accent:${card.accentColor}"` : '';
      const pointsEl = card.pointsHtml
        ? `<p class="manual-card-points">${card.pointsHtml}</p>`
        : '';
      return `
        <section class="manual-card"${accentStyle}>
          <div class="manual-card-head">
            <span class="manual-card-title">${card.title}</span>
            <span class="manual-card-tag">${card.tag}</span>
          </div>
          <div class="manual-card-visual">${card.visualHtml}</div>
          ${pointsEl}
        </section>
      `;
    })
    .join('');

  return `
    <div class="manual-screen-wrap"${testIdAttr}>
      <div class="manual-lead-banner" data-testid="manual-lead-banner">${spec.leadBannerHtml}</div>
      <div class="manual-unified-grid" data-testid="manual-unified-grid">${cardsHtml}</div>
    </div>
  `;
}

/**
 * 3-Tab Unified Visual Game Manual & Wu Xing Strategy Guide Modal.
 * Fixed shell dimensions eliminate layout shift when switching across all 3 tabs.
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
    const spec = buildManualTabScreenSpec(this.activeTab, this.lastState);
    this.bodyEl.innerHTML = renderManualScreenHtml(spec);
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
  }
}
