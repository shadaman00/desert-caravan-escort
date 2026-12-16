import type { ResourceKey } from '@/data/upgradeItemData';

export const RESOURCE_ICON_SVG: Record<ResourceKey, string> = {
  gold: `<svg class="acb-res-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="#facc15" stroke="#854d0e" stroke-width="1.4"/><circle cx="8" cy="8" r="3.4" fill="none" stroke="#fef9c3" stroke-width="1.1"/></svg>`,
  gears: `<svg class="acb-res-svg" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.3" fill="none" stroke="#38bdf8" stroke-width="2.2"/><circle cx="8" cy="8" r="1.7" fill="#bae6fd"/><path d="M8 1.2v2M8 12.8v2M1.2 8h2M12.8 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M12.8 3.2l-1.4 1.4M4.6 11.4l-1.4 1.4" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  steelPlates: `<svg class="acb-res-svg" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10" rx="2" fill="#94a3b8" stroke="#e2e8f0" stroke-width="1.3"/><circle cx="4.6" cy="5.4" r="0.9" fill="#1e293b"/><circle cx="11.4" cy="5.4" r="0.9" fill="#1e293b"/><circle cx="4.6" cy="10.6" r="0.9" fill="#1e293b"/><circle cx="11.4" cy="10.6" r="0.9" fill="#1e293b"/></svg>`,
  trainingTomes: `<svg class="acb-res-svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.8A1.8 1.8 0 0 1 4.8 1H13v13H4.8A1.8 1.8 0 0 1 3 12.2z" fill="#7e22ce" stroke="#e9d5ff" stroke-width="1.2"/><path d="M5.5 4.5h5.2M5.5 7.5h4.2" stroke="#f3e8ff" stroke-width="1.3" stroke-linecap="round"/></svg>`,
};

export interface ResourceCostBreakdown {
  readonly key: ResourceKey;
  readonly have: number;
  readonly cost: number;
  readonly remain: number;
  readonly sufficient: boolean;
  readonly shortfall: number;
}

export interface ActionCostRequirement {
  readonly key: ResourceKey;
  readonly have: number;
  readonly cost: number;
}

export interface ActionCostButtonOptions {
  readonly testId: string;
  readonly label: string;
  readonly title?: string;
  readonly requirements: readonly ActionCostRequirement[];
  readonly maxed?: boolean;
  readonly maxedText?: string;
  readonly stageCapped?: boolean;
  readonly capLockText?: string;
  readonly rollDeltas?: Partial<Record<ResourceKey, { from: number; to: number; delta: number }>>;
  readonly variant?: 'primary' | 'promote' | 'compact';
  readonly onClick: () => void;
  readonly onHoverChange?: (active: boolean) => void;
}

export interface ActionCostButtonHandle {
  readonly el: HTMLElement;
  readonly buttonEl: HTMLButtonElement;
  readonly costStripEl: HTMLElement;
}

/**
 * Pure calculation for inline action-cost remaining & shortfall telemetry.
 */
export function computeResourceCostItem(
  key: ResourceKey,
  have: number,
  cost: number
): ResourceCostBreakdown {
  const safeHave = Math.max(0, Math.floor(have));
  const safeCost = Math.max(0, Math.floor(cost));
  const sufficient = safeHave >= safeCost;
  const remain = sufficient ? safeHave - safeCost : 0;
  const shortfall = sufficient ? 0 : safeCost - safeHave;
  return {
    key,
    have: safeHave,
    cost: safeCost,
    remain,
    sufficient,
    shortfall,
  };
}

/**
 * Formats inline cost chip copy directly integrated above an action button.
 */
export function formatActionCostChipText(item: ResourceCostBreakdown, compact = false): string {
  const fmt = (n: number): string => n.toLocaleString('en-US');
  if (!item.sufficient) {
    return compact
      ? `${fmt(item.have)}/${fmt(item.cost)} (부족 ${fmt(item.shortfall)})`
      : `보유 ${fmt(item.have)} / ${fmt(item.cost)} (부족 ${fmt(item.shortfall)})`;
  }
  if (compact) {
    return `${fmt(item.have)}→${fmt(item.remain)} (-${fmt(item.cost)})`;
  }
  return `보유 ${fmt(item.have)} → ${fmt(item.remain)} (-${fmt(item.cost)})`;
}

/**
 * Tier 3 conditional visibility: Supply Drawer chip renders ONLY when chests or free draws exist.
 */
export function shouldShowSupplyDrawerChip(
  unopenedTotal: number,
  dailyFreeRemaining: number
): boolean {
  return Math.max(0, unopenedTotal) + Math.max(0, dailyFreeRemaining) > 0;
}

/**
 * Unified Action-Cost Button (v5.0):
 * Embeds live "보유 N -> M (-C)" preview, insufficient red highlight, rolling countdown,
 * floating "-Δ" feedback, and hover/focus gauge linking right at the thumb zone (0px eye travel).
 */
export function createActionCostButton(opts: ActionCostButtonOptions): ActionCostButtonHandle {
  const card = document.createElement('div');
  card.className = [
    'acb-card',
    opts.variant === 'promote' ? 'is-promote' : opts.variant === 'compact' ? 'is-compact' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (opts.title) {
    const titleEl = document.createElement('div');
    titleEl.className = 'acb-title';
    titleEl.textContent = opts.title;
    card.appendChild(titleEl);
  }

  const activeReqs = opts.requirements.filter((r) => r.cost > 0);
  const items = activeReqs.map((r) => computeResourceCostItem(r.key, r.have, r.cost));
  const allAffordable = !opts.maxed && !opts.stageCapped && items.every((it) => it.sufficient);

  const costStrip = document.createElement('div');
  costStrip.className = 'acb-cost-strip';
  costStrip.dataset.testid = `acb-cost-${opts.testId}`;

  if (opts.maxed) {
    const maxChip = document.createElement('span');
    maxChip.className = 'acb-cost-chip is-maxed';
    maxChip.textContent = opts.maxedText ?? '최고 등급 달성';
    costStrip.appendChild(maxChip);
  } else if (opts.stageCapped) {
    const lockChip = document.createElement('div');
    lockChip.className = 'camp-cap-lock-badge acb-lock-badge';
    lockChip.dataset.testid = `cap-lock-${opts.testId}`;
    lockChip.textContent = opts.capLockText ?? '성장 상한 도달';
    costStrip.appendChild(lockChip);
  } else {
    const isMulti = items.length > 1;
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = item.sufficient ? 'acb-cost-chip is-ok' : 'acb-cost-chip is-short';
      chip.dataset.testid = `acb-chip-${opts.testId}-${item.key}`;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'acb-icon-wrap';
      iconWrap.innerHTML = RESOURCE_ICON_SVG[item.key];

      const textEl = document.createElement('span');
      textEl.className = 'acb-cost-text';
      textEl.textContent = formatActionCostChipText(item, isMulti);

      chip.append(iconWrap, textEl);

      const roll = opts.rollDeltas?.[item.key];
      if (roll && roll.delta < 0 && typeof window !== 'undefined') {
        const floatEl = document.createElement('span');
        floatEl.className = 'acb-float-delta';
        floatEl.textContent = String(roll.delta);
        chip.appendChild(floatEl);

        if (typeof window.requestAnimationFrame === 'function') {
          const start = performance.now();
          const duration = 320;
          const step = (now: number) => {
            if (!chip.isConnected) return;
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const animatedHave = Math.round(roll.from + (roll.to - roll.from) * eased);
            const rollingItem = computeResourceCostItem(item.key, animatedHave, item.cost);
            textEl.textContent = formatActionCostChipText(rollingItem, isMulti);
            if (t < 1) {
              window.requestAnimationFrame(step);
            } else {
              textEl.textContent = formatActionCostChipText(item, isMulti);
            }
          };
          window.requestAnimationFrame(step);
        }
      }

      costStrip.appendChild(chip);
    }
  }

  const buttonEl = document.createElement('button');
  buttonEl.type = 'button';
  buttonEl.className = [
    'camp-upgrade-btn',
    'acb-btn',
    allAffordable ? 'is-affordable' : !opts.maxed && !opts.stageCapped ? 'is-insufficient' : '',
  ]
    .filter(Boolean)
    .join(' ');
  buttonEl.dataset.testid = opts.testId;
  buttonEl.disabled = !allAffordable;
  buttonEl.textContent = opts.maxed
    ? (opts.maxedText ?? '최고 레벨')
    : opts.stageCapped
      ? '상한 도달'
      : opts.label;

  buttonEl.addEventListener('click', () => {
    opts.onClick();
  });

  if (opts.onHoverChange) {
    const enter = () => opts.onHoverChange?.(true);
    const leave = () => opts.onHoverChange?.(false);
    card.addEventListener('pointerenter', enter);
    card.addEventListener('focusin', enter);
    card.addEventListener('pointerleave', leave);
    card.addEventListener('focusout', leave);
  }

  card.append(costStrip, buttonEl);
  return {
    el: card,
    buttonEl,
    costStripEl: costStrip,
  };
}
