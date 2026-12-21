import type { SquadRadarMetrics } from '@/data/rosterSynergyData';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface RadarAxisDef {
  readonly key: keyof SquadRadarMetrics;
  readonly label: string;
}

const RADAR_AXES: readonly RadarAxisDef[] = [
  { key: 'atk', label: '공격' },
  { key: 'def', label: '방어' },
  { key: 'spd', label: '기동' },
  { key: 'sup', label: '지원' },
  { key: 'syn', label: '상생' },
];

export interface SquadRadarWidget {
  readonly svg: SVGSVGElement;
  sync(data: { current: SquadRadarMetrics; preview?: SquadRadarMetrics | null }): void;
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

function computePolygonPoints(
  cx: number,
  cy: number,
  maxRadius: number,
  metrics: SquadRadarMetrics
): string {
  const pts: string[] = [];
  for (let i = 0; i < RADAR_AXES.length; i++) {
    const val = Math.max(0, Math.min(100, metrics[RADAR_AXES[i].key])) / 100;
    const angle = (-90 + i * 72) * (Math.PI / 180);
    const x = cx + Math.cos(angle) * maxRadius * val;
    const y = cy + Math.sin(angle) * maxRadius * val;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function computeAxisPoint(
  cx: number,
  cy: number,
  radius: number,
  idx: number
): { x: number; y: number } {
  const angle = (-90 + idx * 72) * (Math.PI / 180);
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  };
}

/**
 * 5-Axis Squadron Telemetry Radar SVG with live Before/After hover/selection delta overlay.
 */
export function createSquadRadarChartWidget(opts?: {
  testId?: string;
}): SquadRadarWidget {
  const cx = 121;
  const cy = 97;
  const maxR = 52;

  const svg = createSvgEl('svg', {
    viewBox: '0 0 242 188',
    class: 'camp-radar-svg',
    role: 'img',
    'aria-label': '부대 5축 전술 방사선 그래프',
  });
  if (opts?.testId) {
    svg.dataset.testid = opts.testId;
  }

  // Concentric reference pentagons (50% and 100%)
  for (const ratio of [0.5, 1.0]) {
    const ringPts: string[] = [];
    for (let i = 0; i < 5; i++) {
      const pt = computeAxisPoint(cx, cy, maxR * ratio, i);
      ringPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    svg.appendChild(
      createSvgEl('polygon', {
        points: ringPts.join(' '),
        class: ratio === 1 ? 'radar-ring-outer' : 'radar-ring-inner',
      })
    );
  }

  // Axis spokes
  for (let i = 0; i < 5; i++) {
    const outer = computeAxisPoint(cx, cy, maxR, i);
    svg.appendChild(
      createSvgEl('line', {
        x1: cx.toFixed(1),
        y1: cy.toFixed(1),
        x2: outer.x.toFixed(1),
        y2: outer.y.toFixed(1),
        class: 'radar-spoke',
      })
    );
  }

  const currentPoly = createSvgEl('polygon', {
    points: '',
    class: 'radar-poly-current',
  });
  const previewPoly = createSvgEl('polygon', {
    points: '',
    class: 'radar-poly-preview hidden',
  });
  const deltaLayer = createSvgEl('g', { class: 'radar-delta-layer' });
  svg.append(currentPoly, previewPoly, deltaLayer);

  const labelEls: SVGTextElement[] = [];
  for (let i = 0; i < RADAR_AXES.length; i++) {
    const pos = computeAxisPoint(cx, cy, maxR + 22, i);
    const label = createSvgEl('text', {
      x: pos.x.toFixed(1),
      y: (pos.y + 4).toFixed(1),
      'text-anchor': 'middle',
      class: 'radar-axis-label',
    });
    svg.appendChild(label);
    labelEls.push(label);
  }

  return {
    svg,
    sync({ current, preview }) {
      currentPoly.setAttribute('points', computePolygonPoints(cx, cy, maxR, current));
      deltaLayer.innerHTML = '';

      const hasPreview = Boolean(
        preview &&
          RADAR_AXES.some((a) => preview[a.key] !== current[a.key])
      );

      if (hasPreview && preview) {
        currentPoly.classList.add('is-comparing');
        previewPoly.classList.remove('hidden');
        previewPoly.setAttribute('points', computePolygonPoints(cx, cy, maxR, preview));
      } else {
        currentPoly.classList.remove('is-comparing');
        previewPoly.classList.add('hidden');
      }

      for (let i = 0; i < RADAR_AXES.length; i++) {
        const axis = RADAR_AXES[i];
        const curVal = current[axis.key];
        const prevVal = hasPreview && preview ? preview[axis.key] : curVal;
        const diff = prevVal - curVal;

        const curPt = computeAxisPoint(cx, cy, maxR * (curVal / 100), i);
        deltaLayer.appendChild(
          createSvgEl('circle', {
            cx: curPt.x.toFixed(1),
            cy: curPt.y.toFixed(1),
            r: '2.4',
            fill: '#cbd5e1',
          })
        );

        if (diff !== 0) {
          const nextPt = computeAxisPoint(cx, cy, maxR * (prevVal / 100), i);
          const up = diff > 0;
          const marker = createSvgEl('text', {
            x: nextPt.x.toFixed(1),
            y: (nextPt.y + (up ? -5 : 9)).toFixed(1),
            'text-anchor': 'middle',
            class: up ? 'radar-delta-up' : 'radar-delta-down',
          });
          marker.textContent = up ? '▲' : '▼';
          deltaLayer.appendChild(marker);

          deltaLayer.appendChild(
            createSvgEl('circle', {
              cx: nextPt.x.toFixed(1),
              cy: nextPt.y.toFixed(1),
              r: '3.0',
              fill: up ? '#22c55e' : '#ef4444',
            })
          );
        }

        const labelEl = labelEls[i];
        if (diff !== 0) {
          labelEl.textContent = `${axis.label} ${prevVal}(${diff > 0 ? `+${diff}` : diff})`;
          labelEl.classList.toggle('is-up', diff > 0);
          labelEl.classList.toggle('is-down', diff < 0);
        } else {
          labelEl.textContent = `${axis.label} ${curVal}`;
          labelEl.classList.remove('is-up', 'is-down');
        }
      }
    },
  };
}
