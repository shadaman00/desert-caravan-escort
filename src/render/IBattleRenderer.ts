import type { ArenaMapSpec } from '@/data/arenaMapData';
import type { CargoGambitId, WagonTrophyId } from '@/data/tacticalDifferentiatorsData';
import type { ArenaCombatSystem } from '@/systems/ArenaCombatSystem';
import type { ObjectiveRuntimeState } from '@/systems/ArenaMapSystem';
import type { SupportUnitState } from '@/systems/SquadAISystem';
import type { SynergySystem } from '@/systems/SynergySystem';
import type { WagonState, WagonTacticalStance } from '@/systems/WagonController';

export interface ArenaRenderFrame {
  mapSpec: ArenaMapSpec;
  objective: Readonly<ObjectiveRuntimeState>;
  playerWagon: Readonly<WagonState>;
  enemyWagon: Readonly<WagonState>;
  units: readonly SupportUnitState[];
  combat: ArenaCombatSystem;
  synergy?: SynergySystem;
  manualLockTargetId: string | null;
  camX: number;
  camY: number;
  elapsedSec: number;
  suddenDeathActive: boolean;
  stage?: number;
  isBossStage?: boolean;
  showMinimap?: boolean;
  tacticalStance?: WagonTacticalStance;
  stanceRingRemainSec?: number;
  selectedCargo?: CargoGambitId;
  equippedTrophy?: WagonTrophyId;
  cadenceFlashRemainSec?: number;
  linkBreakFlashRemainSec?: number;
}

export interface RendererVisualMetrics {
  entityScale: number;
  logicalW: number;
  logicalH: number;
  shakeX: number;
  shakeY: number;
  zoomPunch: number;
  activeTracks: number;
  activeMuzzles: number;
  activeSparks: number;
  activeSandWind: number;
}

/**
 * V4.1 viewport-adaptive entity scale factor:
 * - Portrait (< 1.0 aspect): 0.90x to prevent mobile screen crowding
 * - Standard 16:9 ~ 20:9: 1.00x crisp baseline
 * - Ultrawide (>= 2.25 aspect): 1.05x for wide desktop/foldable screens
 */
export function computeEntityScale(logicalW: number, logicalH: number): number {
  if (logicalH <= 0) return 1.0;
  const aspect = logicalW / logicalH;
  if (aspect < 1.0) return 0.9;
  if (aspect >= 2.25) return 1.05;
  return 1.0;
}

/**
 * Renderer abstraction decoupling battle rendering from the engine loop
 * to support clean future migration from Canvas 2D to WebGL (e.g., PixiJS).
 */
export interface IBattleRenderer {
  resizeCanvas(): void;
  getLogicalSize(): { width: number; height: number };
  getEntityScale(): number;
  clearParticles(): void;
  updateParticles(
    dtSec: number,
    playerWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[],
    enemyWagon?: Readonly<WagonState>,
    combat?: ArenaCombatSystem,
    mapSpec?: ArenaMapSpec
  ): void;
  triggerCameraShake(intensityPx: number, durationSec?: number): void;
  triggerZoomPunch(targetScale?: number, durationSec?: number): void;
  updateCameraFx(dtSec: number): void;
  getVisualMetrics(): RendererVisualMetrics;
  render(frame: ArenaRenderFrame): void;
}
