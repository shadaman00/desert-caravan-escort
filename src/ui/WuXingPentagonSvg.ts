import {
  ELEMENT_COUNTER_MAP,
  ELEMENT_META,
  ELEMENT_ORDER,
  ELEMENT_SYNERGY_PAIRS,
  type ElementPairId,
  type ElementType,
} from '@/data/rosterSynergyData';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const PENTAGON_NODE_COORDS: Record<ElementType, { readonly x: number; readonly y: number }> = {
  SUN: { x: 50, y: 12 },
  SAND: { x: 86, y: 38 },
  STEEL: { x: 72, y: 81 },
  OASIS: { x: 28, y: 81 },
  WIND: { x: 14, y: 38 },
};

export type WuXingWheelViewMode = 'SYNERGY' | 'COUNTER';

export interface WuXingPentagonSyncState {
  activePairs: Readonly<Record<ElementPairId, boolean>>;
  presentElements: Readonly<Record<ElementType, boolean>>;
  brokenElements?: Readonly<Record<ElementType, boolean>>;
  viewMode?: WuXingWheelViewMode;
  selectedElement?: ElementType | null;
  comboActive?: boolean;
  enemyCoreElement?: ElementType | null;
  enemyCoreElements?: readonly ElementType[];
}

export interface WuXingPentagonWidget {
  readonly svg: SVGSVGElement;
  sync(state: WuXingPentagonSyncState): void;
  triggerPulse(elements: readonly ElementType[], pairs: readonly ElementPairId[]): void;
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag);
}

/**
 * Shared inline SVG Wu Xing Pentagon + Star Wheel for both the Battle HUD (compact)
 * and Camp Formation / Codex tabs (interactive Sangsaeng/Sanggeuk views).
 */
export function createWuXingPentagonWidget(options: {
  compact?: boolean;
  testId?: string;
  onSelectElement?: (element: ElementType) => void;
} = {}): WuXingPentagonWidget {
  const compact = Boolean(options.compact);
  const svg = createSvgEl('svg');
  svg.setAttribute('viewBox', compact ? '-4 -4 108 108' : '-12 -12 124 124');
  svg.setAttribute('class', compact ? 'wuxing-svg is-compact' : 'wuxing-svg is-full');
  if (!compact) {
    svg.setAttribute('aria-label', '오행 상생·상극도');
  }
  if (options.testId) {
    svg.dataset.testid = options.testId;
  }

  // Arrowhead marker for Sanggeuk (counter) mode
  const defs = createSvgEl('defs');
  const marker = createSvgEl('marker');
  const markerId = `wx-arrow-${Math.random().toString(36).slice(2, 8)}`;
  marker.setAttribute('id', markerId);
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', '8');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '5');
  marker.setAttribute('markerHeight', '5');
  marker.setAttribute('orient', 'auto-start-reverse');
  const arrowPath = createSvgEl('path');
  arrowPath.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
  arrowPath.setAttribute('fill', '#fb7185');
  marker.appendChild(arrowPath);
  defs.appendChild(marker);
  svg.appendChild(defs);

  const starGroup = createSvgEl('g');
  starGroup.setAttribute('class', 'wuxing-star-group');
  const pairGroup = createSvgEl('g');
  pairGroup.setAttribute('class', 'wuxing-pair-group');
  const nodeGroup = createSvgEl('g');
  nodeGroup.setAttribute('class', 'wuxing-node-group');
  svg.append(starGroup, pairGroup, nodeGroup);

  // Inner 5-pointed star edges (Sanggeuk counter ring)
  const counterLines = new Map<ElementType, SVGLineElement>();
  for (const attacker of ELEMENT_ORDER) {
    const defender = ELEMENT_COUNTER_MAP[attacker];
    const p1 = PENTAGON_NODE_COORDS[attacker];
    const p2 = PENTAGON_NODE_COORDS[defender];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const pad = compact ? 9 : 13;
    const line = createSvgEl('line');
    line.setAttribute('x1', (p1.x + (dx / dist) * pad).toFixed(1));
    line.setAttribute('y1', (p1.y + (dy / dist) * pad).toFixed(1));
    line.setAttribute('x2', (p2.x - (dx / dist) * pad).toFixed(1));
    line.setAttribute('y2', (p2.y - (dy / dist) * pad).toFixed(1));
    line.setAttribute('class', 'wuxing-star-edge');
    line.setAttribute('marker-end', `url(#${markerId})`);
    starGroup.appendChild(line);
    counterLines.set(attacker, line);
  }

  // Outer pentagon edges (Sangsaeng bidirectional synergy pairs)
  const pairLines = new Map<
    ElementPairId,
    { line: SVGLineElement; a: ElementType; b: ElementType; colorHex: string }
  >();
  for (const pair of ELEMENT_SYNERGY_PAIRS) {
    const p1 = PENTAGON_NODE_COORDS[pair.a];
    const p2 = PENTAGON_NODE_COORDS[pair.b];
    const line = createSvgEl('line');
    line.setAttribute('x1', String(p1.x));
    line.setAttribute('y1', String(p1.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    line.setAttribute('class', 'wuxing-pair-edge');
    line.style.setProperty('--pair-color', pair.colorHex);
    pairGroup.appendChild(line);
    pairLines.set(pair.id, { line, a: pair.a, b: pair.b, colorHex: pair.colorHex });
  }

  // 5 Element Vertex Nodes
  const nodeEls = new Map<ElementType, { g: SVGGElement; circle: SVGCircleElement }>();
  const nodeR = compact ? 9.5 : 13;
  for (const el of ELEMENT_ORDER) {
    const meta = ELEMENT_META[el];
    const coord = PENTAGON_NODE_COORDS[el];
    const g = createSvgEl('g');
    g.setAttribute('class', 'wuxing-node');
    g.dataset.testid = `wuxing-node-${el}`;
    g.style.setProperty('--el-color', meta.colorHex);

    const enemyCoreRing = createSvgEl('circle');
    enemyCoreRing.setAttribute('cx', String(coord.x));
    enemyCoreRing.setAttribute('cy', String(coord.y));
    enemyCoreRing.setAttribute('r', String(nodeR + 3.5));
    enemyCoreRing.setAttribute('class', 'wuxing-enemy-core-ring');

    const circle = createSvgEl('circle');
    circle.setAttribute('cx', String(coord.x));
    circle.setAttribute('cy', String(coord.y));
    circle.setAttribute('r', String(nodeR));
    circle.setAttribute('class', 'wuxing-node-circle');

    const label = createSvgEl('text');
    label.setAttribute('x', String(coord.x));
    label.setAttribute('y', String(coord.y + (compact ? 3 : 3.5)));
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('class', 'wuxing-node-label');
    label.textContent = compact ? meta.hanja : meta.icon;

    g.append(enemyCoreRing, circle, label);

    if (!compact) {
      const caption = createSvgEl('text');
      caption.setAttribute('x', String(coord.x));
      caption.setAttribute('y', String(coord.y + (coord.y < 30 ? -16 : 22)));
      caption.setAttribute('text-anchor', 'middle');
      caption.setAttribute('class', 'wuxing-node-caption');
      caption.textContent = meta.name;
      g.appendChild(caption);
    }

    if (options.onSelectElement) {
      g.style.cursor = 'pointer';
      g.addEventListener('click', () => options.onSelectElement?.(el));
    }

    nodeGroup.appendChild(g);
    nodeEls.set(el, { g, circle });
  }

  let pulseTimerId: number | null = null;

  return {
    svg,
    sync(state) {
      const mode: WuXingWheelViewMode = state.viewMode ?? 'SYNERGY';
      svg.classList.toggle('is-mode-counter', mode === 'COUNTER');
      svg.classList.toggle('is-mode-synergy', mode === 'SYNERGY');
      svg.classList.toggle('is-combo-active', Boolean(state.comboActive));

      pairLines.forEach((entry, pairId) => {
        const active = Boolean(state.activePairs[pairId]);
        const aBroken = Boolean(state.brokenElements?.[entry.a]);
        const bBroken = Boolean(state.brokenElements?.[entry.b]);
        const isBroken = !active && (aBroken || bBroken);
        entry.line.classList.toggle('is-active', active);
        entry.line.classList.toggle('is-broken', isBroken);
        entry.line.classList.toggle('is-inactive', !active && !isBroken);
        entry.line.setAttribute(
          'stroke',
          active ? entry.colorHex : isBroken ? '#ef4444' : 'rgba(148,163,184,0.28)'
        );
      });

      counterLines.forEach((line, attacker) => {
        const present = Boolean(state.presentElements[attacker]);
        const isFocused = mode === 'COUNTER' && (!state.selectedElement || state.selectedElement === attacker);
        line.classList.toggle('is-active', mode === 'COUNTER' && present && isFocused);
        line.classList.toggle('is-dim', mode === 'SYNERGY');
      });

      nodeEls.forEach(({ g }, el) => {
        const present = Boolean(state.presentElements[el]);
        const broken = Boolean(state.brokenElements?.[el]);
        const isEnemyCore =
          state.enemyCoreElements && state.enemyCoreElements.length > 0
            ? state.enemyCoreElements.includes(el)
            : state.enemyCoreElement === el;
        g.classList.toggle('is-present', present);
        g.classList.toggle('is-dead', broken);
        g.classList.toggle('is-selected', state.selectedElement === el);
        g.classList.toggle('is-enemy-core', isEnemyCore);
      });
    },
    triggerPulse(elements, pairs) {
      if (pulseTimerId !== null && typeof window !== 'undefined') {
        window.clearTimeout(pulseTimerId);
        pulseTimerId = null;
      }
      nodeEls.forEach(({ g }) => g.classList.remove('is-pulse'));
      pairLines.forEach(({ line }) => line.classList.remove('is-pulse'));

      for (let i = 0; i < elements.length; i++) {
        nodeEls.get(elements[i])?.g.classList.add('is-pulse');
      }
      for (let i = 0; i < pairs.length; i++) {
        pairLines.get(pairs[i])?.line.classList.add('is-pulse');
      }

      if (typeof window !== 'undefined') {
        pulseTimerId = window.setTimeout(() => {
          nodeEls.forEach(({ g }) => g.classList.remove('is-pulse'));
          pairLines.forEach(({ line }) => line.classList.remove('is-pulse'));
          pulseTimerId = null;
        }, 700);
      }
    },
  };
}
