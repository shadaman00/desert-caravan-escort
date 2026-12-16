import type { ArenaMapId } from '@/data/arenaMapData';
import { ObjectPool, type Poolable } from '@/core/ObjectPool';
import {
  CHARACTER_ELEMENT_MAP,
  ELEMENT_ORDER,
  ELEMENT_SYNERGY_PAIRS,
  ENEMY_LINK_BREAK_DEF_REDUCTION,
  ENEMY_LINK_BREAK_VULN_DURATION_SEC,
  FORMATION_COMBO_RADIUS_PX,
  FORMATION_COMBO_SPEC,
  PAIR_LINK_SKILL_SPECS,
  SOLO_RESONANCE_SPECS,
  SUPPORT_ORDER,
  SYNERGY_BEAM_POOL_CAPACITY,
  SYNERGY_BUFF_DURATION_SEC,
  SYNERGY_ESCORT_RADIUS_PX,
  SYNERGY_FULL_SURVIVAL_ATK_BONUS,
  SYNERGY_FULL_SURVIVAL_SPEED_BONUS,
  SYNERGY_LINK_SPECS,
  SYNERGY_SERA_CRITS_REQUIRED,
  WEAK_MARK_DURATION_SEC,
  computeSynergyLinkTier,
  computeSynergyScale,
  getEnemyStageSynergySpec,
  getStageScenarioSpec,
  type CharacterId,
  type ElementPairId,
  type ElementType,
  type SupportCharacterId,
  type SynergyLinkId,
} from '@/data/rosterSynergyData';
import type { ArenaMapSystem } from './ArenaMapSystem';
import type { SupportUnitState } from './SquadAISystem';
import type { WagonController, WagonState } from './WagonController';

export interface PairSkillTriggerEvent {
  readonly pairId: ElementPairId;
  readonly label: string;
  readonly colorHex: string;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
}

export interface SynergyBeamVfx extends Poolable {
  linkId: SynergyLinkId;
  label: string;
  colorHex: string;
  pulseKind: 'SHIELD' | 'HEAL' | 'BUFF';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  remainSec: number;
  maxDurationSec: number;
}

export interface SynergyModifiers {
  fullSynergyActive: boolean;
  teamSpeedMult: number;
  teamAtkMult: number;
  ironEscortActive: boolean;
  tarekDefBonusMult: number;
  wagonDamageShareToTarek: number;
  guardianBlessingRemainSec: number;
  liliCooldownReduction: number;
  liliShieldAmpMult: number;
  solarResonanceRemainSec: number;
  zaraAoeRadiusMult: number;
  zaraSkillDmgMult: number;
  heatMarkRemainSec: number;
  seraMarkedCritMult: number;
  seraMarkedArmorPen: number;
  targetBarrageRemainSec: number;
  kasimFireRateMult: number;
  seraCritStack: number;
  activeLinkCount: number;
  totalTriggersCount: number;
  triggeredThisFrame: boolean;
  // 5-Element Desert Wu Xing Bidirectional Synergy & Tiered Resonance
  wuXingResonanceTier: number;
  wuXingAtkBonusMult: number;
  wuXingSpeedBonusMult: number;
  wuXingDmgReduction: number;
  activeElementPairs: Record<ElementPairId, boolean>;
  aliveElements: Record<ElementType, boolean>;
  brokenElements: Record<ElementType, boolean>;
  // v3.5 3-Tier Synergy & Enemy Counter-Synergy
  soloResonanceActive: Record<CharacterId, boolean>;
  recentPairSkillTrigger: PairSkillTriggerEvent | null;
  comboGauge: number;
  comboActiveRemainSec: number;
  comboAllyAtkSpeedMult: number;
  comboEnemyDefReduction: number;
  comboCenterX: number;
  comboCenterY: number;
  comboRadiusPx: number;
  enemyCoreElement: ElementType;
  enemyCoreElements: ElementType[];
  enemyCoreRotationRemainSec: number;
  enemyLinkRequiredKills: number;
  enemyEscortsDeadCount: number;
  enemyPhase: 1 | 2;
  enemyCoreExposedRemainSec: number;
  enemyCritChanceBonus: number;
  enemyCritDmgMult: number;
  enemyFireRateMult: number;
  enemyArmorPenBonus: number;
  enemyMoveSpeedMult: number;
  enemyScenarioLevel: number;
  enemyWagonName: string;
  enemyLinkName: string;
  enemyLinkActive: boolean;
  enemyLinkBroken: boolean;
  enemyLinkBreakVulnRemainSec: number;
  enemyLinkBreakDefReduction: number;
  enemyCoreSupportUnitId: string | null;
  enemyWagonDmgReduction: number;
  enemyWagonAtkMult: number;
}

export interface WuXingDeckPreview {
  readonly uniqueElementCount: number;
  readonly atkBonusMult: number;
  readonly speedBonusMult: number;
  readonly dmgReduction: number;
  readonly activePairs: Record<ElementPairId, boolean>;
  readonly presentElements: Record<ElementType, boolean>;
}

export function computeWuXingDeckPreview(
  activeSquadIds: readonly SupportCharacterId[]
): WuXingDeckPreview {
  const presentElements: Record<ElementType, boolean> = {
    SUN: true, // Kasim is always deployed on the Caravan
    SAND: false,
    STEEL: false,
    OASIS: false,
    WIND: false,
  };
  for (let i = 0; i < activeSquadIds.length; i++) {
    presentElements[CHARACTER_ELEMENT_MAP[activeSquadIds[i]]] = true;
  }

  let uniqueElementCount = 0;
  for (const el of ELEMENT_ORDER) {
    if (presentElements[el]) uniqueElementCount += 1;
  }

  const activePairs = {
    WIND_SUN: presentElements.WIND && presentElements.SUN,
    SUN_SAND: presentElements.SUN && presentElements.SAND,
    SAND_STEEL: presentElements.SAND && presentElements.STEEL,
    STEEL_OASIS: presentElements.STEEL && presentElements.OASIS,
    OASIS_WIND: presentElements.OASIS && presentElements.WIND,
  };

  const atkBonusMult =
    uniqueElementCount >= 5
      ? 1.18
      : uniqueElementCount === 4
        ? 1.1
        : uniqueElementCount === 3
          ? 1.06
          : 1.0;
  const speedBonusMult =
    uniqueElementCount >= 5
      ? 1.12
      : uniqueElementCount === 4
        ? 1.08
        : uniqueElementCount === 3
          ? 1.06
          : uniqueElementCount === 2
            ? 1.04
            : 1.0;
  const dmgReduction = uniqueElementCount >= 5 ? 0.08 : uniqueElementCount === 4 ? 0.05 : 0;

  return {
    uniqueElementCount,
    atkBonusMult,
    speedBonusMult,
    dmgReduction,
    activePairs,
    presentElements,
  };
}

function createSynergyBeam(): SynergyBeamVfx {
  return {
    active: false,
    linkId: 'IRON_ESCORT',
    label: '',
    colorHex: '#D97706',
    pulseKind: 'SHIELD',
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    remainSec: 0,
    maxDurationSec: 0.6,
  };
}

function resetSynergyBeam(b: SynergyBeamVfx): void {
  b.active = false;
  b.remainSec = 0;
}

const DEFAULT_STARS: Record<CharacterId, number> = {
  kasim: 1,
  tarek: 1,
  sera: 1,
  zara: 1,
  lili: 1,
  harun: 1,
  nadia: 1,
  aziz: 1,
  bark: 1,
};

function makeFalseSoloMap(): Record<CharacterId, boolean> {
  return {
    kasim: false,
    tarek: false,
    sera: false,
    zara: false,
    lili: false,
    harun: false,
    nadia: false,
    aziz: false,
    bark: false,
  };
}

function makeZeroPairCooldowns(): Record<ElementPairId, number> {
  return {
    WIND_SUN: 0,
    SUN_SAND: 0,
    SAND_STEEL: 0,
    STEEL_OASIS: 0,
    OASIS_WIND: 0,
  };
}

function makeFalseElements(): Record<ElementType, boolean> {
  return { SUN: false, SAND: false, STEEL: false, OASIS: false, WIND: false };
}

function makeFalsePairs(): Record<ElementPairId, boolean> {
  return {
    WIND_SUN: false,
    SUN_SAND: false,
    SAND_STEEL: false,
    STEEL_OASIS: false,
    OASIS_WIND: false,
  };
}

/**
 * Pure 5-Way Cyclic Synergy & Full-Team Survival Buff System (zero DOM/Canvas/Audio refs).
 * Uses pre-allocated ObjectPool<SynergyBeamVfx> (capacity 10) for zero-GC VFX rendering.
 */
export class SynergySystem {
  public readonly beamPool = new ObjectPool<SynergyBeamVfx>(
    SYNERGY_BEAM_POOL_CAPACITY,
    createSynergyBeam,
    resetSynergyBeam
  );

  private readonly starTiers: Record<CharacterId, number> = { ...DEFAULT_STARS };
  private readonly linkTiers: Record<SynergyLinkId, number> = {
    IRON_ESCORT: 1,
    GUARDIAN_BLESSING: 1,
    SOLAR_RESONANCE: 1,
    HEAT_MARK: 1,
    TARGET_BARRAGE: 1,
  };
  private readonly linkScales: Record<SynergyLinkId, number> = {
    IRON_ESCORT: 1,
    GUARDIAN_BLESSING: 1,
    SOLAR_RESONANCE: 1,
    HEAT_MARK: 1,
    TARGET_BARRAGE: 1,
  };

  private readonly activeMap: Record<SynergyLinkId, boolean> = {
    IRON_ESCORT: false,
    GUARDIAN_BLESSING: false,
    SOLAR_RESONANCE: false,
    HEAT_MARK: false,
    TARGET_BARRAGE: false,
  };

  private readonly modifiers: SynergyModifiers = {
    fullSynergyActive: false,
    teamSpeedMult: 1.0,
    teamAtkMult: 1.0,
    ironEscortActive: false,
    tarekDefBonusMult: 1.0,
    wagonDamageShareToTarek: 0,
    guardianBlessingRemainSec: 0,
    liliCooldownReduction: 0,
    liliShieldAmpMult: 1.0,
    solarResonanceRemainSec: 0,
    zaraAoeRadiusMult: 1.0,
    zaraSkillDmgMult: 1.0,
    heatMarkRemainSec: 0,
    seraMarkedCritMult: 1.6,
    seraMarkedArmorPen: 0.3,
    targetBarrageRemainSec: 0,
    kasimFireRateMult: 1.0,
    seraCritStack: 0,
    activeLinkCount: 0,
    totalTriggersCount: 0,
    triggeredThisFrame: false,
    wuXingResonanceTier: 5,
    wuXingAtkBonusMult: 1.18,
    wuXingSpeedBonusMult: 1.12,
    wuXingDmgReduction: 0.08,
    activeElementPairs: makeFalsePairs(),
    aliveElements: makeFalseElements(),
    brokenElements: makeFalseElements(),
    soloResonanceActive: makeFalseSoloMap(),
    recentPairSkillTrigger: null,
    comboGauge: 0,
    comboActiveRemainSec: 0,
    comboAllyAtkSpeedMult: 1.0,
    comboEnemyDefReduction: 0,
    comboCenterX: 0,
    comboCenterY: 0,
    comboRadiusPx: FORMATION_COMBO_RADIUS_PX,
    enemyCoreElement: 'SAND',
    enemyCoreElements: ['SAND'],
    enemyCoreRotationRemainSec: 0,
    enemyLinkRequiredKills: 1,
    enemyEscortsDeadCount: 0,
    enemyPhase: 1,
    enemyCoreExposedRemainSec: 0,
    enemyCritChanceBonus: 0,
    enemyCritDmgMult: 1.5,
    enemyFireRateMult: 1.0,
    enemyArmorPenBonus: 0,
    enemyMoveSpeedMult: 1.0,
    enemyScenarioLevel: 1,
    enemyWagonName: '아포피스 잔재 마차',
    enemyLinkName: '사막 외피',
    enemyLinkActive: false,
    enemyLinkBroken: false,
    enemyLinkBreakVulnRemainSec: 0,
    enemyLinkBreakDefReduction: 0,
    enemyCoreSupportUnitId: null,
    enemyWagonDmgReduction: 0,
    enemyWagonAtkMult: 1.0,
  };

  private deckElements: Record<ElementType, boolean> = makeFalseElements();
  private readonly pairSkillCooldowns: Record<ElementPairId, number> = makeZeroPairCooldowns();
  private pairGlobalCooldownSec = 0;
  private enemyConfiguredDmgReduction = 0;
  private enemyConfiguredAtkMult = 1.0;
  private enemyConfiguredCritBonus = 0;
  private enemyConfiguredCritMult = 1.5;
  private enemyConfiguredFireRate = 1.0;
  private enemyConfiguredArmorPen = 0;
  private enemyConfiguredMoveSpeed = 1.0;
  private enemyRotatesCoreBelowHalfHp = false;
  private enemyCoreRotationIdx = 0;
  private ironBeamCooldownSec = 0;
  private heatBeamCooldownSec = 0;
  private efficiencyMult = 1.0;

  public reset(
    starTiers?: Partial<Record<CharacterId, number>>,
    activeSquadIds: readonly SupportCharacterId[] = SUPPORT_ORDER
  ): void {
    this.beamPool.releaseAll();

    this.starTiers.kasim = Math.max(1, Math.min(5, Math.floor(starTiers?.kasim ?? 1)));
    this.starTiers.tarek = Math.max(1, Math.min(5, Math.floor(starTiers?.tarek ?? 1)));
    this.starTiers.sera = Math.max(1, Math.min(5, Math.floor(starTiers?.sera ?? 1)));
    this.starTiers.zara = Math.max(1, Math.min(5, Math.floor(starTiers?.zara ?? 1)));
    this.starTiers.lili = Math.max(1, Math.min(5, Math.floor(starTiers?.lili ?? 1)));
    this.starTiers.harun = Math.max(1, Math.min(5, Math.floor(starTiers?.harun ?? 1)));
    this.starTiers.nadia = Math.max(1, Math.min(5, Math.floor(starTiers?.nadia ?? 1)));
    this.starTiers.aziz = Math.max(1, Math.min(5, Math.floor(starTiers?.aziz ?? 1)));
    this.starTiers.bark = Math.max(1, Math.min(5, Math.floor(starTiers?.bark ?? 1)));

    this.deckElements = makeFalseElements();
    this.deckElements.SUN = true;
    for (let i = 0; i < activeSquadIds.length; i++) {
      this.deckElements[CHARACTER_ELEMENT_MAP[activeSquadIds[i]]] = true;
    }

    for (let i = 0; i < SYNERGY_LINK_SPECS.length; i++) {
      const spec = SYNERGY_LINK_SPECS[i];
      const tier = computeSynergyLinkTier(this.starTiers[spec.from], this.starTiers[spec.to]);
      this.linkTiers[spec.id] = tier;
      this.linkScales[spec.id] = computeSynergyScale(tier);
      this.activeMap[spec.id] = false;
    }

    for (const pair of ELEMENT_SYNERGY_PAIRS) {
      this.pairSkillCooldowns[pair.id] = 0;
    }
    this.pairGlobalCooldownSec = 0;
    this.modifiers.soloResonanceActive = makeFalseSoloMap();
    this.modifiers.recentPairSkillTrigger = null;
    this.modifiers.comboGauge = 0;
    this.modifiers.comboActiveRemainSec = 0;
    this.modifiers.comboAllyAtkSpeedMult = 1.0;
    this.modifiers.comboEnemyDefReduction = 0;
    this.modifiers.comboCenterX = 0;
    this.modifiers.comboCenterY = 0;
    this.modifiers.comboRadiusPx = FORMATION_COMBO_RADIUS_PX;
    this.modifiers.enemyCoreElement = 'SAND';
    this.modifiers.enemyCoreElements = ['SAND'];
    this.modifiers.enemyCoreRotationRemainSec = 0;
    this.modifiers.enemyLinkRequiredKills = 1;
    this.modifiers.enemyEscortsDeadCount = 0;
    this.modifiers.enemyPhase = 1;
    this.modifiers.enemyCoreExposedRemainSec = 0;
    this.modifiers.enemyCritChanceBonus = 0;
    this.modifiers.enemyCritDmgMult = 1.5;
    this.modifiers.enemyFireRateMult = 1.0;
    this.modifiers.enemyArmorPenBonus = 0;
    this.modifiers.enemyMoveSpeedMult = 1.0;
    this.modifiers.enemyScenarioLevel = 1;
    this.modifiers.enemyWagonName = '아포피스 잔재 마차';
    this.modifiers.enemyLinkName = '사막 외피';
    this.modifiers.enemyLinkActive = false;
    this.modifiers.enemyLinkBroken = false;
    this.modifiers.enemyLinkBreakVulnRemainSec = 0;
    this.modifiers.enemyLinkBreakDefReduction = 0;
    this.modifiers.enemyCoreSupportUnitId = null;
    this.modifiers.enemyWagonDmgReduction = 0;
    this.modifiers.enemyWagonAtkMult = 1.0;
    this.enemyConfiguredDmgReduction = 0;
    this.enemyConfiguredAtkMult = 1.0;
    this.enemyConfiguredCritBonus = 0;
    this.enemyConfiguredCritMult = 1.5;
    this.enemyConfiguredFireRate = 1.0;
    this.enemyConfiguredArmorPen = 0;
    this.enemyConfiguredMoveSpeed = 1.0;
    this.enemyRotatesCoreBelowHalfHp = false;
    this.enemyCoreRotationIdx = 0;

    this.modifiers.fullSynergyActive = false;
    this.modifiers.teamSpeedMult = 1.0;
    this.modifiers.teamAtkMult = 1.0;
    this.modifiers.ironEscortActive = false;
    this.modifiers.guardianBlessingRemainSec = 0;
    this.modifiers.solarResonanceRemainSec = 0;
    this.modifiers.heatMarkRemainSec = 0;
    this.modifiers.targetBarrageRemainSec = 0;
    this.modifiers.seraCritStack = 0;
    this.modifiers.activeLinkCount = 0;
    this.modifiers.totalTriggersCount = 0;
    this.modifiers.triggeredThisFrame = false;

    this.ironBeamCooldownSec = 0;
    this.heatBeamCooldownSec = 0;
    this.efficiencyMult = 1.0;
    this.recomputeScaledModifiers();
  }

  public configureEnemyStageSynergy(
    mapId: ArenaMapId,
    stage: number,
    units: readonly SupportUnitState[]
  ): void {
    const spec = getEnemyStageSynergySpec(mapId, stage);
    const scenario = getStageScenarioSpec(stage);
    const enemyUnits = units.filter((u) => u.team === 'ENEMY');
    const coreUnit = enemyUnits[spec.coreSupportSlotIdx] ?? enemyUnits[0] ?? null;

    this.modifiers.enemyScenarioLevel = spec.scenarioLevel;
    this.modifiers.enemyWagonName = spec.wagonName;
    this.modifiers.enemyCoreElement = spec.coreElement;
    this.modifiers.enemyCoreElements = [...spec.coreElements];
    this.modifiers.enemyLinkName = spec.linkName;
    this.modifiers.enemyCoreSupportUnitId = coreUnit ? coreUnit.id : null;
    this.modifiers.enemyLinkRequiredKills = spec.linkBreakKillsRequired;
    this.modifiers.enemyPhase = 1;
    this.modifiers.enemyCoreExposedRemainSec = 0;
    this.enemyRotatesCoreBelowHalfHp = Boolean(scenario.rotatesCoreBelowHalfHp);
    this.enemyCoreRotationIdx = 0;
    this.modifiers.enemyCoreRotationRemainSec = 0;

    this.enemyConfiguredDmgReduction = spec.wagonDmgReduction;
    this.enemyConfiguredAtkMult = spec.wagonAtkBonusMult;
    this.enemyConfiguredCritBonus = spec.critChanceBonus;
    this.enemyConfiguredCritMult = spec.critDmgMult;
    this.enemyConfiguredFireRate = spec.fireRateMult;
    this.enemyConfiguredArmorPen = spec.armorPenBonus;
    this.enemyConfiguredMoveSpeed = spec.moveSpeedMult;

    const deadCount = enemyUnits.filter((u) => !u.alive).length;
    this.modifiers.enemyEscortsDeadCount = deadCount;

    const active =
      spec.linkBreakKillsRequired >= 2
        ? deadCount < spec.linkBreakKillsRequired
        : Boolean(coreUnit && coreUnit.alive);
    this.modifiers.enemyLinkActive = active;
    this.modifiers.enemyLinkBroken = !active;
    this.modifiers.enemyLinkBreakVulnRemainSec = 0;
    this.modifiers.enemyLinkBreakDefReduction = 0;
    this.applyEnemyLinkModifiers(active);
  }

  private applyEnemyLinkModifiers(active: boolean): void {
    this.modifiers.enemyWagonDmgReduction = active ? this.enemyConfiguredDmgReduction : 0;
    this.modifiers.enemyWagonAtkMult = active ? this.enemyConfiguredAtkMult : 1.0;
    this.modifiers.enemyCritChanceBonus = active ? this.enemyConfiguredCritBonus : 0;
    this.modifiers.enemyCritDmgMult = active ? this.enemyConfiguredCritMult : 1.5;
    this.modifiers.enemyFireRateMult = active ? this.enemyConfiguredFireRate : 1.0;
    this.modifiers.enemyArmorPenBonus = active ? this.enemyConfiguredArmorPen : 0;
    this.modifiers.enemyMoveSpeedMult = active ? this.enemyConfiguredMoveSpeed : 1.0;
  }

  public onEnemyUnitKilled(unitId: string): boolean {
    if (!this.modifiers.enemyLinkActive) return false;
    if (this.modifiers.enemyLinkRequiredKills >= 2) {
      this.modifiers.enemyEscortsDeadCount += 1;
      if (this.modifiers.enemyEscortsDeadCount >= this.modifiers.enemyLinkRequiredKills) {
        this.modifiers.enemyLinkActive = false;
        this.modifiers.enemyLinkBroken = true;
        this.modifiers.enemyLinkBreakVulnRemainSec = ENEMY_LINK_BREAK_VULN_DURATION_SEC;
        this.modifiers.enemyLinkBreakDefReduction = ENEMY_LINK_BREAK_DEF_REDUCTION;
        this.applyEnemyLinkModifiers(false);
        return true;
      }
      return false;
    }
    if (
      this.modifiers.enemyCoreSupportUnitId !== null &&
      this.modifiers.enemyCoreSupportUnitId === unitId
    ) {
      this.modifiers.enemyLinkActive = false;
      this.modifiers.enemyLinkBroken = true;
      this.modifiers.enemyLinkBreakVulnRemainSec = ENEMY_LINK_BREAK_VULN_DURATION_SEC;
      this.modifiers.enemyLinkBreakDefReduction = ENEMY_LINK_BREAK_DEF_REDUCTION;
      this.applyEnemyLinkModifiers(false);
      return true;
    }
    return false;
  }

  public forceBreakEnemyLink(): boolean {
    if (!this.modifiers.enemyLinkActive) return false;
    this.modifiers.enemyLinkActive = false;
    this.modifiers.enemyLinkBroken = true;
    this.modifiers.enemyLinkBreakVulnRemainSec = ENEMY_LINK_BREAK_VULN_DURATION_SEC;
    this.modifiers.enemyLinkBreakDefReduction = ENEMY_LINK_BREAK_DEF_REDUCTION;
    this.applyEnemyLinkModifiers(false);
    return true;
  }

  public tryActivateFormationCombo(playerWagon?: Readonly<WagonState>): boolean {
    if (
      this.modifiers.comboActiveRemainSec > 0 ||
      this.modifiers.comboGauge < 100 ||
      this.modifiers.wuXingResonanceTier < FORMATION_COMBO_SPEC.minElements
    ) {
      return false;
    }
    this.modifiers.comboGauge = 0;
    this.modifiers.comboActiveRemainSec = FORMATION_COMBO_SPEC.durationSec;
    this.modifiers.comboAllyAtkSpeedMult = FORMATION_COMBO_SPEC.allyAtkSpeedMult;
    this.modifiers.comboEnemyDefReduction = FORMATION_COMBO_SPEC.enemyDefReduction;
    if (playerWagon) {
      this.modifiers.comboCenterX = playerWagon.x;
      this.modifiers.comboCenterY = playerWagon.y;
      this.modifiers.comboRadiusPx = FORMATION_COMBO_RADIUS_PX;
    }
    this.modifiers.totalTriggersCount += 1;
    this.modifiers.triggeredThisFrame = true;
    return true;
  }

  public getModifiers(): Readonly<SynergyModifiers> {
    return this.modifiers;
  }

  public getLinkActiveMap(): Readonly<Record<SynergyLinkId, boolean>> {
    return this.activeMap;
  }

  public getLinkTier(linkId: SynergyLinkId): number {
    return this.linkTiers[linkId];
  }

  public getLinkScale(linkId: SynergyLinkId): number {
    return this.linkScales[linkId];
  }

  public update(
    dtSec: number,
    playerWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[],
    arenaEfficiencyMult = 1.0,
    mapSystem?: ArenaMapSystem,
    enemyWagon?: Readonly<WagonState>
  ): void {
    this.modifiers.triggeredThisFrame = false;
    this.modifiers.recentPairSkillTrigger = null;
    this.efficiencyMult = Math.max(1.0, arenaEfficiencyMult);

    if (dtSec > 0) {
      if (this.ironBeamCooldownSec > 0) {
        this.ironBeamCooldownSec = Math.max(0, this.ironBeamCooldownSec - dtSec);
      }
      if (this.heatBeamCooldownSec > 0) {
        this.heatBeamCooldownSec = Math.max(0, this.heatBeamCooldownSec - dtSec);
      }
      if (this.pairGlobalCooldownSec > 0) {
        this.pairGlobalCooldownSec = Math.max(0, this.pairGlobalCooldownSec - dtSec);
      }
      for (const pair of ELEMENT_SYNERGY_PAIRS) {
        if (this.pairSkillCooldowns[pair.id] > 0) {
          this.pairSkillCooldowns[pair.id] = Math.max(0, this.pairSkillCooldowns[pair.id] - dtSec);
        }
      }
      if (this.modifiers.comboActiveRemainSec > 0) {
        this.modifiers.comboActiveRemainSec = Math.max(
          0,
          this.modifiers.comboActiveRemainSec - dtSec
        );
        if (this.modifiers.comboActiveRemainSec <= 0) {
          this.modifiers.comboAllyAtkSpeedMult = 1.0;
          this.modifiers.comboEnemyDefReduction = 0;
        }
      }
      if (this.modifiers.enemyLinkBreakVulnRemainSec > 0) {
        this.modifiers.enemyLinkBreakVulnRemainSec = Math.max(
          0,
          this.modifiers.enemyLinkBreakVulnRemainSec - dtSec
        );
        if (this.modifiers.enemyLinkBreakVulnRemainSec <= 0) {
          this.modifiers.enemyLinkBreakDefReduction = 0;
        }
      }
      if (this.modifiers.guardianBlessingRemainSec > 0) {
        this.modifiers.guardianBlessingRemainSec = Math.max(
          0,
          this.modifiers.guardianBlessingRemainSec - dtSec
        );
      }
      if (this.modifiers.solarResonanceRemainSec > 0) {
        this.modifiers.solarResonanceRemainSec = Math.max(
          0,
          this.modifiers.solarResonanceRemainSec - dtSec
        );
      }
      if (this.modifiers.heatMarkRemainSec > 0) {
        this.modifiers.heatMarkRemainSec = Math.max(0, this.modifiers.heatMarkRemainSec - dtSec);
      }
      if (this.modifiers.targetBarrageRemainSec > 0) {
        this.modifiers.targetBarrageRemainSec = Math.max(
          0,
          this.modifiers.targetBarrageRemainSec - dtSec
        );
      }

      this.beamPool.forEachActive((b) => {
        b.remainSec -= dtSec;
        if (b.remainSec <= 0) {
          this.beamPool.release(b);
        }
      });
    }

    // Evaluate 5-member full survival, Wu Xing live elements & Tarek/frontline Iron Escort proximity
    let alivePlayerAllies = 0;
    let tarek: SupportUnitState | null = null;
    for (const el of ELEMENT_ORDER) {
      this.modifiers.aliveElements[el] = false;
    }
    if (playerWagon.hp > 0) {
      this.modifiers.aliveElements.SUN = true;
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.team === 'PLAYER' && u.alive) {
        alivePlayerAllies += 1;
        this.modifiers.aliveElements[u.element] = true;
        if (u.charId === 'tarek') {
          tarek = u;
        }
      }
    }

    // Sync enemy core support link status, Lv.9 core rotation & Lv.10 phase 2 awakening
    let deadEnemyCount = 0;
    let coreAlive = false;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.team !== 'ENEMY') continue;
      if (!u.alive) deadEnemyCount += 1;
      if (this.modifiers.enemyCoreSupportUnitId && u.id === this.modifiers.enemyCoreSupportUnitId) {
        coreAlive = u.alive;
      }
    }
    if (this.modifiers.comboActiveRemainSec > 0) {
      this.modifiers.comboCenterX = playerWagon.x;
      this.modifiers.comboCenterY = playerWagon.y;
      this.modifiers.comboRadiusPx = FORMATION_COMBO_RADIUS_PX;
    }

    const wasLinkBroken = this.modifiers.enemyLinkBroken;
    this.modifiers.enemyEscortsDeadCount = deadEnemyCount;
    if (this.modifiers.enemyLinkRequiredKills >= 2) {
      const linkNow = deadEnemyCount < this.modifiers.enemyLinkRequiredKills;
      this.modifiers.enemyLinkActive = linkNow;
      this.modifiers.enemyLinkBroken = !linkNow;
      this.applyEnemyLinkModifiers(linkNow);
    } else if (this.modifiers.enemyCoreSupportUnitId) {
      this.modifiers.enemyLinkActive = coreAlive;
      this.modifiers.enemyLinkBroken = !coreAlive;
      this.applyEnemyLinkModifiers(coreAlive);
    }
    if (!wasLinkBroken && this.modifiers.enemyLinkBroken) {
      this.modifiers.enemyLinkBreakVulnRemainSec = ENEMY_LINK_BREAK_VULN_DURATION_SEC;
      this.modifiers.enemyLinkBreakDefReduction = ENEMY_LINK_BREAK_DEF_REDUCTION;
    }

    if (dtSec > 0 && this.modifiers.enemyCoreExposedRemainSec > 0) {
      this.modifiers.enemyCoreExposedRemainSec = Math.max(
        0,
        this.modifiers.enemyCoreExposedRemainSec - dtSec
      );
    }

    if (enemyWagon && enemyWagon.maxHp > 0 && enemyWagon.hp > 0) {
      const eHpRatio = enemyWagon.hp / enemyWagon.maxHp;

      // Lv.9: Rotate active core element clockwise every 15s below 50% HP
      if (this.enemyRotatesCoreBelowHalfHp && eHpRatio <= 0.5) {
        if (this.modifiers.enemyCoreRotationRemainSec <= 0) {
          this.modifiers.enemyCoreRotationRemainSec = 15.0;
        } else if (dtSec > 0) {
          this.modifiers.enemyCoreRotationRemainSec -= dtSec;
          if (this.modifiers.enemyCoreRotationRemainSec <= 0) {
            this.modifiers.enemyCoreRotationRemainSec = 15.0;
            const rotOrder: readonly ElementType[] = ['SUN', 'SAND', 'STEEL', 'OASIS'];
            this.enemyCoreRotationIdx = (this.enemyCoreRotationIdx + 1) % rotOrder.length;
            const nextEl = rotOrder[this.enemyCoreRotationIdx];
            this.modifiers.enemyCoreElement = nextEl;
            this.modifiers.enemyCoreElements = [nextEl];
          }
        }
      }

      // Lv.10: Phase 2 awakening (<50% HP) + Core exposure when player controls altar & triggers [태양 오행진]
      if (this.modifiers.enemyScenarioLevel >= 10 && eHpRatio < 0.5) {
        this.modifiers.enemyPhase = 2;
        const playerOwnsAltar = mapSystem?.getObjectiveState().owner === 'PLAYER';
        if (
          playerOwnsAltar &&
          this.modifiers.comboActiveRemainSec > 0 &&
          this.modifiers.enemyCoreExposedRemainSec <= 0
        ) {
          this.modifiers.enemyCoreExposedRemainSec = 5.0;
        }
      }
    }

    let uniqueAliveEl = 0;
    for (const el of ELEMENT_ORDER) {
      const alive = this.modifiers.aliveElements[el];
      if (alive) uniqueAliveEl += 1;
      this.modifiers.brokenElements[el] = this.deckElements[el] && !alive;
    }

    this.modifiers.wuXingResonanceTier = uniqueAliveEl;
    this.modifiers.wuXingAtkBonusMult =
      uniqueAliveEl >= 5 ? 1.18 : uniqueAliveEl === 4 ? 1.1 : uniqueAliveEl === 3 ? 1.06 : 1.0;
    this.modifiers.wuXingSpeedBonusMult =
      uniqueAliveEl >= 5
        ? 1.12
        : uniqueAliveEl === 4
          ? 1.08
          : uniqueAliveEl === 3
            ? 1.06
            : uniqueAliveEl === 2
              ? 1.04
              : 1.0;
    this.modifiers.wuXingDmgReduction =
      uniqueAliveEl >= 5 ? 0.08 : uniqueAliveEl === 4 ? 0.05 : 0;

    for (let i = 0; i < ELEMENT_SYNERGY_PAIRS.length; i++) {
      const pair = ELEMENT_SYNERGY_PAIRS[i];
      this.modifiers.activeElementPairs[pair.id] =
        this.modifiers.aliveElements[pair.a] && this.modifiers.aliveElements[pair.b];
    }

    // Tier 1: Solo Resonance evaluation (equipment & terrain alignment)
    this.evaluateSoloResonances(playerWagon, units, mapSystem);

    // Tier 2: Pair Link auto-trigger within 240px (at most 1 trigger per 2.0s global pacing)
    if (dtSec > 0 && this.pairGlobalCooldownSec <= 0) {
      this.evaluatePairLinkSkills(playerWagon, units);
    }

    // Tier 3: 3~5 Element Formation Combo ([태양 오행진]) gauge charging
    if (
      dtSec > 0 &&
      this.modifiers.comboActiveRemainSec <= 0 &&
      uniqueAliveEl >= FORMATION_COMBO_SPEC.minElements
    ) {
      const ratePerSec = uniqueAliveEl >= 5 ? 12 : 8;
      this.modifiers.comboGauge = Math.min(100, this.modifiers.comboGauge + ratePerSec * dtSec);
    }

    const fullAlive = playerWagon.hp > 0 && alivePlayerAllies === 4;
    this.modifiers.fullSynergyActive = fullAlive;
    this.modifiers.teamSpeedMult = fullAlive ? 1 + SYNERGY_FULL_SURVIVAL_SPEED_BONUS : 1.0;
    this.modifiers.teamAtkMult = fullAlive ? 1 + SYNERGY_FULL_SURVIVAL_ATK_BONUS : 1.0;

    let escortNow = false;
    if (tarek && playerWagon.hp > 0) {
      const dx = tarek.x - playerWagon.x;
      const dy = tarek.y - playerWagon.y;
      escortNow = dx * dx + dy * dy <= SYNERGY_ESCORT_RADIUS_PX * SYNERGY_ESCORT_RADIUS_PX;
    }

    const wasEscort = this.modifiers.ironEscortActive;
    this.modifiers.ironEscortActive = escortNow;

    if (escortNow && tarek && (!wasEscort || this.ironBeamCooldownSec <= 0)) {
      this.ironBeamCooldownSec = 4.2;
      this.spawnLinkBeam('IRON_ESCORT', playerWagon.x, playerWagon.y, tarek.x, tarek.y);
    }

    this.recomputeScaledModifiers();
  }

  private evaluateSoloResonances(
    playerWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[],
    mapSystem?: ArenaMapSystem
  ): void {
    const soloMap = this.modifiers.soloResonanceActive;
    soloMap.kasim =
      playerWagon.hp > 0 && playerWagon.equippedTurret === SOLO_RESONANCE_SPECS.kasim.requiredTurret;
    soloMap.tarek = false;
    soloMap.sera = false;
    soloMap.zara = false;
    soloMap.lili = false;
    soloMap.harun = false;
    soloMap.nadia = false;
    soloMap.aziz = false;
    soloMap.bark = false;

    const playerOwnsObjective = mapSystem?.getObjectiveState().owner === 'PLAYER';

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || u.team !== 'PLAYER') continue;
      const spec = SOLO_RESONANCE_SPECS[u.charId];
      if (!spec) continue;
      if (spec.conditionType === 'TURRET_MATCH') {
        soloMap[u.charId] = playerWagon.equippedTurret === spec.requiredTurret;
      } else if (spec.conditionType === 'TERRAIN_OBJECTIVE') {
        const inObj = mapSystem ? mapSystem.isPointInCentralObjective(u.x, u.y) : false;
        soloMap[u.charId] = playerWagon.equippedTurret === spec.requiredTurret || inObj;
      } else if (spec.conditionType === 'TERRAIN_WATER') {
        const onWater = mapSystem
          ? mapSystem.getTerrainZoneAt(u.x, u.y) === 'WATER_STREAM'
          : false;
        soloMap[u.charId] = onWater || Boolean(playerOwnsObjective);
      }
    }
  }

  private findElementAnchor(
    element: ElementType,
    playerWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[]
  ): { x: number; y: number } | null {
    if (element === 'SUN' && playerWagon.hp > 0) {
      return { x: playerWagon.x, y: playerWagon.y };
    }
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.alive && u.team === 'PLAYER' && u.element === element) {
        return { x: u.x, y: u.y };
      }
    }
    return null;
  }

  private evaluatePairLinkSkills(
    playerWagon: Readonly<WagonState>,
    units: readonly SupportUnitState[]
  ): void {
    for (let i = 0; i < PAIR_LINK_SKILL_SPECS.length; i++) {
      const spec = PAIR_LINK_SKILL_SPECS[i];
      if (this.pairSkillCooldowns[spec.id] > 0) continue;
      const posA = this.findElementAnchor(spec.elementA, playerWagon, units);
      const posB = this.findElementAnchor(spec.elementB, playerWagon, units);
      if (!posA || !posB) continue;

      const distSq = (posA.x - posB.x) ** 2 + (posA.y - posB.y) ** 2;
      if (distSq > spec.triggerRangePx * spec.triggerRangePx) continue;

      this.pairSkillCooldowns[spec.id] = spec.cooldownSec;
      this.pairGlobalCooldownSec = 2.0;
      this.modifiers.comboGauge = Math.min(100, this.modifiers.comboGauge + 12);
      this.modifiers.totalTriggersCount += 1;
      this.modifiers.triggeredThisFrame = true;
      this.modifiers.recentPairSkillTrigger = {
        pairId: spec.id,
        label: spec.name,
        colorHex: spec.colorHex,
        fromX: posA.x,
        fromY: posA.y,
        toX: posB.x,
        toY: posB.y,
      };

      const b = this.beamPool.acquire();
      if (b) {
        b.linkId = 'IRON_ESCORT';
        b.label = spec.name;
        b.colorHex = spec.colorHex;
        b.pulseKind =
          spec.id === 'SUN_SAND' || spec.id === 'STEEL_OASIS'
            ? 'SHIELD'
            : spec.id === 'OASIS_WIND'
              ? 'HEAL'
              : 'BUFF';
        b.fromX = posA.x;
        b.fromY = posA.y;
        b.toX = posB.x;
        b.toY = posB.y;
        b.maxDurationSec = 0.6;
        b.remainSec = 0.6;
      }
      return;
    }
  }

  public onTarekAbsorbOrTaunt(
    tarek: Readonly<SupportUnitState> | null,
    lili: Readonly<SupportUnitState> | null
  ): void {
    this.modifiers.guardianBlessingRemainSec = SYNERGY_BUFF_DURATION_SEC;
    if (tarek && lili && tarek.alive && lili.alive) {
      this.spawnLinkBeam('GUARDIAN_BLESSING', tarek.x, tarek.y, lili.x, lili.y);
    } else {
      this.modifiers.totalTriggersCount += 1;
      this.modifiers.triggeredThisFrame = true;
    }
    this.recomputeScaledModifiers();
  }

  public onLiliBuffedZara(
    lili: Readonly<SupportUnitState> | null,
    zara: Readonly<SupportUnitState> | null
  ): void {
    this.modifiers.solarResonanceRemainSec = SYNERGY_BUFF_DURATION_SEC;
    if (lili && zara && lili.alive && zara.alive) {
      this.spawnLinkBeam('SOLAR_RESONANCE', lili.x, lili.y, zara.x, zara.y);
    } else {
      this.modifiers.totalTriggersCount += 1;
      this.modifiers.triggeredThisFrame = true;
    }
    this.recomputeScaledModifiers();
  }

  public onZaraMarkedTarget(
    zara: Readonly<SupportUnitState> | null,
    sera: Readonly<SupportUnitState> | null
  ): void {
    this.modifiers.heatMarkRemainSec = WEAK_MARK_DURATION_SEC;
    if (this.heatBeamCooldownSec <= 0) {
      this.heatBeamCooldownSec = 1.2;
      if (zara && sera && zara.alive && sera.alive) {
        this.spawnLinkBeam('HEAT_MARK', zara.x, zara.y, sera.x, sera.y);
      } else {
        this.modifiers.totalTriggersCount += 1;
        this.modifiers.triggeredThisFrame = true;
      }
    }
    this.recomputeScaledModifiers();
  }

  public onSeraCrit(
    sera: Readonly<SupportUnitState> | null,
    playerWagonCtrl: WagonController
  ): boolean {
    this.modifiers.seraCritStack += 1;
    if (this.modifiers.seraCritStack < SYNERGY_SERA_CRITS_REQUIRED) {
      return false;
    }

    this.modifiers.seraCritStack = 0;
    this.modifiers.targetBarrageRemainSec = SYNERGY_BUFF_DURATION_SEC;

    const eff = this.linkScales.TARGET_BARRAGE * this.efficiencyMult;
    playerWagonCtrl.addUltGauge(Math.round(15 * eff));

    const pw = playerWagonCtrl.getState();
    if (sera && sera.alive) {
      this.spawnLinkBeam('TARGET_BARRAGE', sera.x, sera.y, pw.x, pw.y);
    } else {
      this.modifiers.totalTriggersCount += 1;
      this.modifiers.triggeredThisFrame = true;
    }

    this.recomputeScaledModifiers();
    return true;
  }

  private spawnLinkBeam(
    linkId: SynergyLinkId,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number
  ): void {
    const spec = SYNERGY_LINK_SPECS.find((s) => s.id === linkId);
    this.modifiers.totalTriggersCount += 1;
    this.modifiers.triggeredThisFrame = true;

    const b = this.beamPool.acquire();
    if (!b) return;
    b.linkId = linkId;
    b.label = `${spec?.name ?? linkId}!`;
    b.colorHex = spec?.colorHex ?? '#facc15';
    b.pulseKind =
      linkId === 'IRON_ESCORT'
        ? 'SHIELD'
        : linkId === 'GUARDIAN_BLESSING'
          ? 'HEAL'
          : 'BUFF';
    b.fromX = fromX;
    b.fromY = fromY;
    b.toX = toX;
    b.toY = toY;
    b.maxDurationSec = 0.6;
    b.remainSec = 0.6;
  }

  private recomputeScaledModifiers(): void {
    const eff = this.efficiencyMult;

    const escortScale = this.linkScales.IRON_ESCORT * eff;
    const escortOn = this.modifiers.ironEscortActive;
    this.modifiers.tarekDefBonusMult = escortOn ? 1 + 0.25 * escortScale : 1.0;
    this.modifiers.wagonDamageShareToTarek = escortOn
      ? Math.min(0.38, 0.2 * escortScale)
      : 0;

    const guardScale = this.linkScales.GUARDIAN_BLESSING * eff;
    const guardOn = this.modifiers.guardianBlessingRemainSec > 0;
    this.modifiers.liliCooldownReduction = guardOn ? Math.min(0.35, 0.15 * guardScale) : 0;
    this.modifiers.liliShieldAmpMult = guardOn ? 1 + 0.2 * guardScale : 1.0;

    const solarScale = this.linkScales.SOLAR_RESONANCE * eff;
    const solarOn = this.modifiers.solarResonanceRemainSec > 0;
    this.modifiers.zaraAoeRadiusMult = solarOn ? 1 + 0.25 * solarScale : 1.0;
    this.modifiers.zaraSkillDmgMult = solarOn ? 1 + 0.2 * solarScale : 1.0;

    const heatScale = this.linkScales.HEAT_MARK * eff;
    const heatOn = this.modifiers.heatMarkRemainSec > 0;
    this.modifiers.seraMarkedCritMult = 1 + 0.6 * heatScale;
    this.modifiers.seraMarkedArmorPen = Math.min(0.55, 0.3 * heatScale);

    const barrageScale = this.linkScales.TARGET_BARRAGE * eff;
    const barrageOn = this.modifiers.targetBarrageRemainSec > 0;
    this.modifiers.kasimFireRateMult = barrageOn ? 1 + 0.3 * barrageScale : 1.0;

    this.activeMap.IRON_ESCORT = escortOn;
    this.activeMap.GUARDIAN_BLESSING = guardOn;
    this.activeMap.SOLAR_RESONANCE = solarOn;
    this.activeMap.HEAT_MARK = heatOn;
    this.activeMap.TARGET_BARRAGE = barrageOn;

    let count = 0;
    if (escortOn) count += 1;
    if (guardOn) count += 1;
    if (solarOn) count += 1;
    if (heatOn) count += 1;
    if (barrageOn) count += 1;
    this.modifiers.activeLinkCount = count;
  }
}
