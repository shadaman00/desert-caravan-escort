import { createStore } from 'zustand/vanilla';
import type { ArenaMapId } from './arenaMapData';
import type { TurretId } from './masterData';
import type { MiniGameType } from './miniGameData';
import {
  CARGO_GAMBIT_ORDER,
  WAGON_TROPHY_ORDER,
  WAGON_TROPHY_SPECS,
  type CargoGambitId,
  type WagonTrophyId,
} from './tacticalDifferentiatorsData';
import {
  ALL_MERCENARY_ORDER,
  DECK_PRESETS,
  SUPPORT_ORDER,
  type CharacterId,
  type DeckPresetSpec,
  type SupportCharacterId,
} from './rosterSynergyData';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettingsState } from './audioManifest';
import type { MiniGameResultPayload } from '@/systems/MiniGameManager';
import {
  CHARACTER_ORDER,
  CHEST_MERGE_COUNT,
  DAILY_FREE_SUPPLY_CHESTS,
  DUPLICATE_GEAR_GOLD_REFUND,
  MAX_STAR_TIER,
  MAX_UPGRADE_LEVEL,
  type ChestTier,
  type GearRarity,
  type GearSlot,
} from './upgradeItemData';
import {
  advanceMonetizationTimers,
  type AdMonetizationState,
  type AdTier,
} from '@/systems/AdTierManager';
import {
  computeChestPromoteCost,
  computeGrowthLevelCap,
  computeHeroLevelCost,
  computeHeroPromoteCost,
  computeMatchReward,
  computeWagonUpgradeCost,
  isRarityHigher,
  rollChestGearReward,
  type MatchRewardSettlement,
} from '@/systems/UpgradeEconomy';

export const SAVE_STORAGE_KEY_V3 = 'sandwalker_arena_save_v3';
export const SAVE_BACKUP_KEY_V3 = 'sandwalker_arena_save_backup';
export const CURRENT_SCHEMA_VERSION_V3 = '3.0.0';

export type WagonTurretType = 'HARPOON' | 'LASER' | 'MORTAR';
export type MercenaryKey = SupportCharacterId;

export const WAGON_TURRET_ORDER: readonly WagonTurretType[] = ['HARPOON', 'LASER', 'MORTAR'];

export function turretTypeToId(type: WagonTurretType): TurretId {
  if (type === 'LASER') return 'TUR_02';
  if (type === 'MORTAR') return 'TUR_03';
  return 'TUR_01';
}

export function turretIdToType(id: TurretId): WagonTurretType {
  if (id === 'TUR_02') return 'LASER';
  if (id === 'TUR_03') return 'MORTAR';
  return 'HARPOON';
}

export interface SquadGearRecord {
  level: number;
  weaponRarity: GearRarity;
  trinketRarity: GearRarity;
}

export interface ChestOpenOutcome {
  readonly opened: boolean;
  readonly tier: ChestTier;
  readonly targetChar: CharacterId | null;
  readonly slot: GearSlot | null;
  readonly rarity: GearRarity | null;
  readonly upgraded: boolean;
  readonly refundGold: number;
}

export interface ArenaSaveStateV3 {
  schemaVersion: '3.0.0';
  currencies: {
    gold: number;
    gears: number;
    emblems: number;
    steelPlates: number;
    trainingTomes: number;
    unopenedChests: {
      common: number;
      rare: number;
      legend: number;
    };
  };
  wagon: {
    armorLv: number;
    engineLv: number;
    equippedTurret: WagonTurretType;
    unlockedTurrets: WagonTurretType[];
    turretLevels: Record<WagonTurretType, number>;
  };
  mercenaries: Record<MercenaryKey, { level: number; unlocked: boolean }>;
  activeSquadIds: SupportCharacterId[];
  starTiers: Record<CharacterId, number>;
  squadGear: Record<CharacterId, SquadGearRecord>;
  matchStats: {
    currentStage: number;
    highestUnlockedStage: number;
    winsCount: number;
    lossesCount: number;
    totalMatches: number;
    winStreak: number;
    consecutiveWinsWithoutMiniGame: number;
    lastMiniGameType: MiniGameType | null;
    discountActive: boolean;
    dailyFreeChestsRemaining: number;
    campaignCleared: boolean;
    bestEndlessStage: number;
  };
  selectedMapId: ArenaMapId | 'AUTO';
  selectedCargo?: CargoGambitId;
  unlockedTrophies?: WagonTrophyId[];
  equippedTrophy?: WagonTrophyId;
  monetization: AdMonetizationState;
  audioSettings: AudioSettingsState;
}

export function createInitialArenaSaveStateV3(): ArenaSaveStateV3 {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION_V3,
    currencies: {
      gold: 300,
      gears: 5,
      emblems: 0,
      steelPlates: 2,
      trainingTomes: 2,
      unopenedChests: {
        common: 1,
        rare: 0,
        legend: 0,
      },
    },
    wagon: {
      armorLv: 1,
      engineLv: 1,
      equippedTurret: 'HARPOON',
      unlockedTurrets: ['HARPOON', 'LASER', 'MORTAR'],
      turretLevels: {
        HARPOON: 1,
        LASER: 1,
        MORTAR: 1,
      },
    },
    mercenaries: {
      tarek: { level: 1, unlocked: true },
      sera: { level: 1, unlocked: true },
      zara: { level: 1, unlocked: true },
      lili: { level: 1, unlocked: true },
      harun: { level: 1, unlocked: true },
      nadia: { level: 1, unlocked: true },
      aziz: { level: 1, unlocked: true },
    },
    activeSquadIds: [...SUPPORT_ORDER],
    starTiers: {
      kasim: 1,
      tarek: 1,
      sera: 1,
      zara: 1,
      lili: 1,
      harun: 1,
      nadia: 1,
      aziz: 1,
    },
    squadGear: {
      kasim: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      tarek: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      sera: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      zara: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      lili: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      harun: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      nadia: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
      aziz: { level: 1, weaponRarity: 'COMMON', trinketRarity: 'COMMON' },
    },
    matchStats: {
      currentStage: 1,
      highestUnlockedStage: 1,
      winsCount: 0,
      lossesCount: 0,
      totalMatches: 0,
      winStreak: 0,
      consecutiveWinsWithoutMiniGame: 0,
      lastMiniGameType: null,
      discountActive: false,
      dailyFreeChestsRemaining: DAILY_FREE_SUPPLY_CHESTS,
      campaignCleared: false,
      bestEndlessStage: 0,
    },
    selectedMapId: 'AUTO',
    selectedCargo: 'NONE',
    unlockedTrophies: [],
    equippedTrophy: 'NONE',
    monetization: {
      adTier: 0,
      playTimeSecWithoutAd: 0,
      oasisVisitsSinceLastInterstitial: 0,
      dailyAdSkipRemaining: 2,
      secSinceLastInterstitial: 0,
      zone1FirstOasisSettled: false,
      totalInterstitialsShown: 0,
      totalRewardedWatched: 0,
    },
    audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
  };
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function clampInt(val: unknown, fallback: number, min = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.floor(num));
}

function sanitizeTurretType(val: unknown): WagonTurretType {
  return val === 'LASER' || val === 'MORTAR' || val === 'HARPOON' ? val : 'HARPOON';
}

function sanitizeGearRarity(val: unknown): GearRarity {
  if (val === 'RARE' || val === 'EPIC' || val === 'LEGEND') return val;
  return 'COMMON';
}

function sanitizeMapSelection(val: unknown): ArenaMapId | 'AUTO' {
  if (val === 'ARENA_OASIS' || val === 'ARENA_CANYON' || val === 'ARENA_TEMPLE' || val === 'AUTO') {
    return val;
  }
  return 'AUTO';
}

export function sanitizeArenaSaveStateV3(raw: unknown): ArenaSaveStateV3 | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== CURRENT_SCHEMA_VERSION_V3) return null;

  const base = createInitialArenaSaveStateV3();
  const cur = (obj.currencies as Record<string, unknown> | undefined) ?? {};
  const chestsRaw = (cur.unopenedChests as Record<string, unknown> | undefined) ?? {};
  const wag = (obj.wagon as Record<string, unknown> | undefined) ?? {};
  const tLv = (wag.turretLevels as Record<string, unknown> | undefined) ?? {};
  const mercs = (obj.mercenaries as Record<string, Record<string, unknown>> | undefined) ?? {};
  const stars = (obj.starTiers as Record<string, unknown> | undefined) ?? {};
  const gearRaw = (obj.squadGear as Record<string, Record<string, unknown>> | undefined) ?? {};
  const stats = (obj.matchStats as Record<string, unknown> | undefined) ?? {};
  const mon = (obj.monetization as Record<string, unknown> | undefined) ?? {};
  const aud = (obj.audioSettings as Record<string, unknown> | undefined) ?? {};

  const unlockedRaw = Array.isArray(wag.unlockedTurrets) ? wag.unlockedTurrets : base.wagon.unlockedTurrets;
  const unlockedSet = new Set<WagonTurretType>(['HARPOON']);
  for (const item of unlockedRaw) {
    unlockedSet.add(sanitizeTurretType(item));
  }
  const equipped = sanitizeTurretType(wag.equippedTurret);
  if (!unlockedSet.has(equipped)) {
    unlockedSet.add(equipped);
  }

  const adTierRaw = Number(mon.adTier);
  const adTier: AdTier = adTierRaw === 1 || adTierRaw === 2 || adTierRaw === 3 ? adTierRaw : 0;

  const clampVol = (v: unknown, def: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(1, Math.max(0, n));
  };

  const sanitizedMercs = {} as Record<MercenaryKey, { level: number; unlocked: boolean }>;
  for (const m of ALL_MERCENARY_ORDER) {
    sanitizedMercs[m] = {
      level: clampInt(mercs[m]?.level, 1, 1),
      unlocked: mercs[m]?.unlocked !== false,
    };
  }

  const rawActive = Array.isArray(obj.activeSquadIds) ? obj.activeSquadIds : SUPPORT_ORDER;
  const activeSet = new Set<SupportCharacterId>();
  for (const item of rawActive) {
    if (typeof item === 'string' && ALL_MERCENARY_ORDER.includes(item as SupportCharacterId)) {
      activeSet.add(item as SupportCharacterId);
      if (activeSet.size === 4) break;
    }
  }
  for (const fallbackId of SUPPORT_ORDER) {
    if (activeSet.size >= 4) break;
    activeSet.add(fallbackId);
  }
  const activeSquadIds = Array.from(activeSet);

  const squadGear = {} as Record<CharacterId, SquadGearRecord>;
  const sanitizedStars = {} as Record<CharacterId, number>;
  for (const ch of CHARACTER_ORDER) {
    const entry = gearRaw[ch] ?? {};
    const fallbackMercLv = ch === 'kasim' ? 1 : sanitizedMercs[ch].level;
    squadGear[ch] = {
      level: Math.min(MAX_UPGRADE_LEVEL, clampInt(entry.level, fallbackMercLv, 1)),
      weaponRarity: sanitizeGearRarity(entry.weaponRarity),
      trinketRarity: sanitizeGearRarity(entry.trinketRarity),
    };
    sanitizedStars[ch] = Math.min(MAX_STAR_TIER, clampInt(stars[ch], 1, 1));
  }

  const migratedStage = clampInt(stats.currentStage, 1, 1);
  const migratedEndless = clampInt(stats.bestEndlessStage, 0, 0);
  const migratedCleared = Boolean(stats.campaignCleared);
  const migratedHighestUnlocked = Math.max(
    1,
    clampInt(stats.highestUnlockedStage, 1, 1),
    migratedStage,
    migratedEndless,
    migratedCleared ? 11 : 1
  );

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION_V3,
    currencies: {
      gold: clampInt(cur.gold, base.currencies.gold, 0),
      gears: clampInt(cur.gears, base.currencies.gears, 0),
      emblems: clampInt(cur.emblems, base.currencies.emblems, 0),
      steelPlates: clampInt(cur.steelPlates, base.currencies.steelPlates, 0),
      trainingTomes: clampInt(cur.trainingTomes, base.currencies.trainingTomes, 0),
      unopenedChests: {
        common: clampInt(chestsRaw.common, base.currencies.unopenedChests.common, 0),
        rare: clampInt(chestsRaw.rare, base.currencies.unopenedChests.rare, 0),
        legend: clampInt(chestsRaw.legend, base.currencies.unopenedChests.legend, 0),
      },
    },
    wagon: {
      armorLv: Math.min(MAX_UPGRADE_LEVEL, clampInt(wag.armorLv, base.wagon.armorLv, 1)),
      engineLv: Math.min(MAX_UPGRADE_LEVEL, clampInt(wag.engineLv, base.wagon.engineLv, 1)),
      equippedTurret: equipped,
      unlockedTurrets: Array.from(unlockedSet),
      turretLevels: {
        HARPOON: Math.min(MAX_UPGRADE_LEVEL, clampInt(tLv.HARPOON, 1, 1)),
        LASER: Math.min(MAX_UPGRADE_LEVEL, clampInt(tLv.LASER, 1, 1)),
        MORTAR: Math.min(MAX_UPGRADE_LEVEL, clampInt(tLv.MORTAR, 1, 1)),
      },
    },
    mercenaries: sanitizedMercs,
    activeSquadIds,
    starTiers: sanitizedStars,
    squadGear,
    matchStats: {
      currentStage: migratedStage,
      highestUnlockedStage: migratedHighestUnlocked,
      winsCount: clampInt(stats.winsCount, 0, 0),
      lossesCount: clampInt(stats.lossesCount, 0, 0),
      totalMatches: clampInt(stats.totalMatches, 0, 0),
      winStreak: clampInt(stats.winStreak, 0, 0),
      consecutiveWinsWithoutMiniGame: clampInt(stats.consecutiveWinsWithoutMiniGame, 0, 0),
      lastMiniGameType:
        stats.lastMiniGameType === 'CLOCKWORK_CUT' ||
        stats.lastMiniGameType === 'SUPPLY_CATCH' ||
        stats.lastMiniGameType === 'MIRAGE_CHEST'
          ? stats.lastMiniGameType
          : null,
      discountActive: Boolean(stats.discountActive),
      dailyFreeChestsRemaining: Math.min(
        DAILY_FREE_SUPPLY_CHESTS,
        clampInt(stats.dailyFreeChestsRemaining, DAILY_FREE_SUPPLY_CHESTS, 0)
      ),
      campaignCleared: migratedCleared,
      bestEndlessStage: migratedEndless,
    },
    selectedMapId: sanitizeMapSelection(obj.selectedMapId),
    selectedCargo: CARGO_GAMBIT_ORDER.includes(obj.selectedCargo as CargoGambitId)
      ? (obj.selectedCargo as CargoGambitId)
      : 'NONE',
    unlockedTrophies: Array.isArray(obj.unlockedTrophies)
      ? obj.unlockedTrophies.filter(
          (id): id is WagonTrophyId =>
            typeof id === 'string' && id !== 'NONE' && WAGON_TROPHY_ORDER.includes(id as WagonTrophyId)
        )
      : [],
    equippedTrophy: WAGON_TROPHY_ORDER.includes(obj.equippedTrophy as WagonTrophyId)
      ? (obj.equippedTrophy as WagonTrophyId)
      : 'NONE',
    monetization: {
      adTier,
      playTimeSecWithoutAd: Math.max(0, Number(mon.playTimeSecWithoutAd) || 0),
      oasisVisitsSinceLastInterstitial: clampInt(mon.oasisVisitsSinceLastInterstitial, 0, 0),
      dailyAdSkipRemaining: clampInt(mon.dailyAdSkipRemaining, 2, 0),
      secSinceLastInterstitial: Math.max(0, Number(mon.secSinceLastInterstitial) || 0),
      zone1FirstOasisSettled: Boolean(mon.zone1FirstOasisSettled),
      totalInterstitialsShown: clampInt(mon.totalInterstitialsShown, 0, 0),
      totalRewardedWatched: clampInt(mon.totalRewardedWatched, 0, 0),
    },
    audioSettings: {
      bgmMuted: Boolean(aud.bgmMuted),
      sfxMuted: Boolean(aud.sfxMuted),
      bgmVolume: clampVol(aud.bgmVolume, DEFAULT_AUDIO_SETTINGS.bgmVolume),
      sfxVolume: clampVol(aud.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
    },
  };
}

export function loadArenaSaveStateV3(): { state: ArenaSaveStateV3; recoveredFromBackup: boolean } {
  const storage = getStorageSafe();
  if (!storage) {
    return { state: createInitialArenaSaveStateV3(), recoveredFromBackup: false };
  }

  const tryParseKey = (key: string): ArenaSaveStateV3 | null => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      return sanitizeArenaSaveStateV3(JSON.parse(raw));
    } catch {
      return null;
    }
  };

  const primary = tryParseKey(SAVE_STORAGE_KEY_V3);
  if (primary) {
    return { state: primary, recoveredFromBackup: false };
  }

  const backup = tryParseKey(SAVE_BACKUP_KEY_V3);
  if (backup) {
    return { state: backup, recoveredFromBackup: true };
  }

  return { state: createInitialArenaSaveStateV3(), recoveredFromBackup: false };
}

export function persistArenaSaveStateV3(state: ArenaSaveStateV3): void {
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    const serialized = JSON.stringify(state);
    const existing = storage.getItem(SAVE_STORAGE_KEY_V3);
    if (existing) {
      storage.setItem(SAVE_BACKUP_KEY_V3, existing);
    }
    storage.setItem(SAVE_STORAGE_KEY_V3, serialized);
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}

export interface ArenaStoreActions {
  cycleWagonTurret: () => WagonTurretType;
  equipWagonTurret: (turret: WagonTurretType) => boolean;
  swapActiveSquadMember: (slotIndex: number, nextMerc: SupportCharacterId) => boolean;
  applyDeckPreset: (presetId: DeckPresetSpec['id']) => void;
  setSelectedMapId: (mapId: ArenaMapId | 'AUTO') => void;
  setSelectedCargo: (cargo: CargoGambitId) => void;
  equipWagonTrophy: (trophy: WagonTrophyId) => boolean;
  unlockTrophiesForStage: (stageCleared: number) => WagonTrophyId[];
  setStageTier: (stage: number) => void;
  setCharacterStarTier: (id: CharacterId, star: number) => void;
  setAudioSettings: (next: Partial<AudioSettingsState>) => void;
  addPlayTimeForAd: (deltaSec: number) => void;
  settleMatchReward: (
    won: boolean,
    bonusMult?: number,
    stagePlayedOverride?: number,
    rewardOptions?: { cargo?: CargoGambitId; playerHpRatio?: number }
  ) => MatchRewardSettlement;
  upgradeWagonArmor: () => boolean;
  upgradeWagonEngine: () => boolean;
  upgradeWagonTurret: (type: WagonTurretType) => boolean;
  upgradeCharacterLevel: (id: CharacterId) => boolean;
  promoteCharacterStar: (id: CharacterId) => boolean;
  openRelicChest: (
    tier: ChestTier,
    rolls?: { rarity?: number; char?: number; slot?: number }
  ) => ChestOpenOutcome;
  claimFreeSupplyChest: () => boolean;
  activateUpgradeDiscount: () => boolean;
  updateMiniGamePity: (nextPity: number, lastType?: MiniGameType | null) => void;
  applyMiniGameBonus: (
    baseReward: MatchRewardSettlement,
    result: MiniGameResultPayload
  ) => {
    addedGold: number;
    addedGears: number;
    addedPlates: number;
    addedTomes: number;
    addedChest: ChestTier | null;
  };
  applyRewardedAdBonus: (extraGold: number, extraGears?: number) => void;
  promoteChestViaAd: (fromTier: 'common' | 'rare') => boolean;
  mergeChests: (fromTier: 'common' | 'rare') => boolean;
  recordCampaignClear: (stageCleared: number) => {
    firstClear: boolean;
    bonusGold: number;
    bonusGears: number;
    bonusLegendChest: number;
  };
  resetAll: () => void;
}

export type ArenaStoreState = ArenaSaveStateV3 & ArenaStoreActions;

export function createArenaSaveStore(initialOverride?: ArenaSaveStateV3) {
  const initial = initialOverride ?? loadArenaSaveStateV3().state;

  const store = createStore<ArenaStoreState>((set, get) => {
    const commit = (updater: (prev: ArenaSaveStateV3) => ArenaSaveStateV3): void => {
      set((prev) => {
        const next = updater(prev);
        persistArenaSaveStateV3(next);
        return next;
      });
    };

    return {
      ...initial,

      cycleWagonTurret: () => {
        const cur = get().wagon;
        const unlocked = cur.unlockedTurrets;
        if (unlocked.length === 0) return cur.equippedTurret;
        const idx = unlocked.indexOf(cur.equippedTurret);
        const next = unlocked[(idx + 1) % unlocked.length] ?? 'HARPOON';
        commit((s) => ({
          ...s,
          wagon: {
            ...s.wagon,
            equippedTurret: next,
          },
        }));
        return next;
      },

      equipWagonTurret: (turret) => {
        const cur = get().wagon;
        if (!cur.unlockedTurrets.includes(turret)) return false;
        commit((s) => ({
          ...s,
          wagon: {
            ...s.wagon,
            equippedTurret: turret,
          },
        }));
        return true;
      },

      swapActiveSquadMember: (slotIndex, nextMerc) => {
        const cur = get();
        if (slotIndex < 0 || slotIndex >= 4) return false;
        if (!cur.mercenaries[nextMerc]?.unlocked) return false;
        const nextList = [...cur.activeSquadIds];
        const existingIdx = nextList.indexOf(nextMerc);
        if (existingIdx === slotIndex) return true;
        if (existingIdx >= 0) {
          const prevAtTarget = nextList[slotIndex];
          nextList[slotIndex] = nextMerc;
          nextList[existingIdx] = prevAtTarget;
        } else {
          nextList[slotIndex] = nextMerc;
        }
        commit((s) => ({
          ...s,
          activeSquadIds: nextList,
        }));
        return true;
      },

      applyDeckPreset: (presetId) => {
        const preset = DECK_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        const cur = get();
        if (preset.squad.some((id) => !cur.mercenaries[id]?.unlocked)) return;
        commit((s) => ({
          ...s,
          activeSquadIds: [...preset.squad],
        }));
      },

      setSelectedMapId: (mapId) => {
        commit((s) => ({
          ...s,
          selectedMapId: mapId,
        }));
      },

      setSelectedCargo: (cargo) => {
        commit((s) => ({
          ...s,
          selectedCargo: cargo,
        }));
      },

      equipWagonTrophy: (trophy) => {
        const cur = get();
        const unlocked = cur.unlockedTrophies ?? [];
        if (trophy !== 'NONE' && !unlocked.includes(trophy)) {
          return false;
        }
        commit((s) => ({
          ...s,
          equippedTrophy: trophy,
        }));
        return true;
      },

      unlockTrophiesForStage: (stageCleared) => {
        const cur = get();
        const unlocked = new Set<WagonTrophyId>(cur.unlockedTrophies ?? []);
        const newlyUnlocked: WagonTrophyId[] = [];
        for (const tid of WAGON_TROPHY_ORDER) {
          if (tid === 'NONE') continue;
          const spec = WAGON_TROPHY_SPECS[tid];
          if (stageCleared >= spec.unlockStage && !unlocked.has(tid)) {
            unlocked.add(tid);
            newlyUnlocked.push(tid);
          }
        }
        if (newlyUnlocked.length > 0) {
          commit((s) => ({
            ...s,
            unlockedTrophies: Array.from(unlocked),
          }));
        }
        return newlyUnlocked;
      },

      setStageTier: (stage) => {
        const clamped = Math.max(1, Math.floor(stage));
        commit((s) => ({
          ...s,
          matchStats: {
            ...s.matchStats,
            currentStage: clamped,
          },
        }));
      },

      setCharacterStarTier: (id, star) => {
        const clamped = Math.max(1, Math.min(MAX_STAR_TIER, Math.floor(star)));
        commit((s) => ({
          ...s,
          starTiers: {
            ...s.starTiers,
            [id]: clamped,
          },
        }));
      },

      setAudioSettings: (next) => {
        commit((s) => ({
          ...s,
          audioSettings: {
            ...s.audioSettings,
            ...next,
          },
        }));
      },

      addPlayTimeForAd: (deltaSec) => {
        if (!(deltaSec > 0)) return;
        commit((s) => ({
          ...s,
          monetization: advanceMonetizationTimers(s.monetization, deltaSec),
        }));
      },

      settleMatchReward: (won, bonusMult = 1.0, stagePlayedOverride, rewardOptions) => {
        const cur = get();
        const playedStage = stagePlayedOverride ?? cur.matchStats.currentStage;
        const reward = computeMatchReward(
          playedStage,
          cur.matchStats.winStreak,
          won,
          bonusMult,
          rewardOptions ?? { cargo: cur.selectedCargo }
        );
        commit((s) => {
          const nextChests = { ...s.currencies.unopenedChests };
          if (reward.chestTier) {
            nextChests[reward.chestTier] += 1;
          }
          return {
            ...s,
            currencies: {
              ...s.currencies,
              gold: s.currencies.gold + reward.gold,
              gears: s.currencies.gears + reward.gears,
              steelPlates: s.currencies.steelPlates + reward.steelPlates,
              trainingTomes: s.currencies.trainingTomes + reward.trainingTomes,
              unopenedChests: nextChests,
            },
            matchStats: {
              ...s.matchStats,
              currentStage: reward.won ? s.matchStats.currentStage + 1 : s.matchStats.currentStage,
              highestUnlockedStage: reward.won
                ? Math.max(s.matchStats.highestUnlockedStage, playedStage + 1)
                : s.matchStats.highestUnlockedStage,
              winsCount: s.matchStats.winsCount + (reward.won ? 1 : 0),
              lossesCount: s.matchStats.lossesCount + (reward.won ? 0 : 1),
              totalMatches: s.matchStats.totalMatches + 1,
              winStreak: reward.winStreakAfter,
            },
          };
        });
        return reward;
      },

      upgradeWagonArmor: () => {
        const s = get();
        const cap = computeGrowthLevelCap(
          s.matchStats.highestUnlockedStage,
          s.matchStats.campaignCleared
        );
        const cost = computeWagonUpgradeCost(
          s.wagon.armorLv,
          s.matchStats.discountActive,
          cap
        );
        if (
          cost.maxed ||
          cost.cappedByStage ||
          s.currencies.gold < cost.gold ||
          s.currencies.steelPlates < cost.steelPlates
        ) {
          return false;
        }
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold - cost.gold,
            steelPlates: prev.currencies.steelPlates - cost.steelPlates,
          },
          wagon: {
            ...prev.wagon,
            armorLv: prev.wagon.armorLv + 1,
          },
          matchStats: {
            ...prev.matchStats,
            discountActive: false,
          },
        }));
        return true;
      },

      upgradeWagonEngine: () => {
        const s = get();
        const cap = computeGrowthLevelCap(
          s.matchStats.highestUnlockedStage,
          s.matchStats.campaignCleared
        );
        const cost = computeWagonUpgradeCost(
          s.wagon.engineLv,
          s.matchStats.discountActive,
          cap
        );
        if (
          cost.maxed ||
          cost.cappedByStage ||
          s.currencies.gold < cost.gold ||
          s.currencies.steelPlates < cost.steelPlates
        ) {
          return false;
        }
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold - cost.gold,
            steelPlates: prev.currencies.steelPlates - cost.steelPlates,
          },
          wagon: {
            ...prev.wagon,
            engineLv: prev.wagon.engineLv + 1,
          },
          matchStats: {
            ...prev.matchStats,
            discountActive: false,
          },
        }));
        return true;
      },

      upgradeWagonTurret: (type) => {
        const s = get();
        const lv = s.wagon.turretLevels[type] ?? 1;
        const cap = computeGrowthLevelCap(
          s.matchStats.highestUnlockedStage,
          s.matchStats.campaignCleared
        );
        const cost = computeWagonUpgradeCost(lv, s.matchStats.discountActive, cap);
        if (
          cost.maxed ||
          cost.cappedByStage ||
          s.currencies.gold < cost.gold ||
          s.currencies.steelPlates < cost.steelPlates
        ) {
          return false;
        }
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold - cost.gold,
            steelPlates: prev.currencies.steelPlates - cost.steelPlates,
          },
          wagon: {
            ...prev.wagon,
            turretLevels: {
              ...prev.wagon.turretLevels,
              [type]: lv + 1,
            },
          },
          matchStats: {
            ...prev.matchStats,
            discountActive: false,
          },
        }));
        return true;
      },

      upgradeCharacterLevel: (id) => {
        const s = get();
        const gearEntry = s.squadGear[id];
        const cap = computeGrowthLevelCap(
          s.matchStats.highestUnlockedStage,
          s.matchStats.campaignCleared
        );
        const cost = computeHeroLevelCost(gearEntry.level, s.matchStats.discountActive, cap);
        if (cost.maxed || cost.cappedByStage || s.currencies.gold < cost.gold) {
          return false;
        }
        const nextLv = gearEntry.level + 1;
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold - cost.gold,
          },
          squadGear: {
            ...prev.squadGear,
            [id]: {
              ...prev.squadGear[id],
              level: nextLv,
            },
          },
          mercenaries:
            id === 'kasim'
              ? prev.mercenaries
              : {
                  ...prev.mercenaries,
                  [id]: {
                    ...prev.mercenaries[id],
                    level: nextLv,
                  },
                },
          matchStats: {
            ...prev.matchStats,
            discountActive: false,
          },
        }));
        return true;
      },

      promoteCharacterStar: (id) => {
        const s = get();
        const curStar = s.starTiers[id] ?? 1;
        const cost = computeHeroPromoteCost(curStar);
        if (
          cost.maxed ||
          s.currencies.gears < cost.gears ||
          s.currencies.trainingTomes < cost.tomes
        ) {
          return false;
        }
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gears: prev.currencies.gears - cost.gears,
            trainingTomes: prev.currencies.trainingTomes - cost.tomes,
          },
          starTiers: {
            ...prev.starTiers,
            [id]: Math.min(MAX_STAR_TIER, curStar + 1),
          },
        }));
        return true;
      },

      openRelicChest: (tier, rolls) => {
        const s = get();
        if (s.currencies.unopenedChests[tier] <= 0) {
          return {
            opened: false,
            tier,
            targetChar: null,
            slot: null,
            rarity: null,
            upgraded: false,
            refundGold: 0,
          };
        }

        const roll = rollChestGearReward(
          tier,
          rolls?.rarity ?? Math.random(),
          rolls?.char ?? Math.random(),
          rolls?.slot ?? Math.random()
        );
        const curEntry = s.squadGear[roll.targetChar];
        const curRarity =
          roll.slot === 'weapon' ? curEntry.weaponRarity : curEntry.trinketRarity;
        const upgraded = isRarityHigher(roll.rarity, curRarity);
        const refundGold = upgraded ? 0 : DUPLICATE_GEAR_GOLD_REFUND;

        commit((prev) => {
          const prevEntry = prev.squadGear[roll.targetChar];
          const nextEntry: SquadGearRecord = upgraded
            ? roll.slot === 'weapon'
              ? { ...prevEntry, weaponRarity: roll.rarity }
              : { ...prevEntry, trinketRarity: roll.rarity }
            : prevEntry;
          return {
            ...prev,
            currencies: {
              ...prev.currencies,
              gold: prev.currencies.gold + refundGold,
              unopenedChests: {
                ...prev.currencies.unopenedChests,
                [tier]: Math.max(0, prev.currencies.unopenedChests[tier] - 1),
              },
            },
            squadGear: {
              ...prev.squadGear,
              [roll.targetChar]: nextEntry,
            },
          };
        });

        return {
          opened: true,
          tier,
          targetChar: roll.targetChar,
          slot: roll.slot,
          rarity: roll.rarity,
          upgraded,
          refundGold,
        };
      },

      claimFreeSupplyChest: () => {
        const s = get();
        if (s.matchStats.dailyFreeChestsRemaining <= 0) return false;
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            unopenedChests: {
              ...prev.currencies.unopenedChests,
              common: prev.currencies.unopenedChests.common + 1,
            },
          },
          matchStats: {
            ...prev.matchStats,
            dailyFreeChestsRemaining: Math.max(0, prev.matchStats.dailyFreeChestsRemaining - 1),
          },
        }));
        return true;
      },

      activateUpgradeDiscount: () => {
        const s = get();
        if (s.matchStats.discountActive) return false;
        commit((prev) => ({
          ...prev,
          matchStats: {
            ...prev.matchStats,
            discountActive: true,
          },
          monetization: {
            ...prev.monetization,
            totalRewardedWatched: prev.monetization.totalRewardedWatched + 1,
          },
        }));
        return true;
      },

      updateMiniGamePity: (nextPity, lastType) => {
        commit((prev) => ({
          ...prev,
          matchStats: {
            ...prev.matchStats,
            consecutiveWinsWithoutMiniGame: Math.max(0, Math.floor(nextPity)),
            lastMiniGameType:
              lastType !== undefined ? lastType : prev.matchStats.lastMiniGameType,
          },
        }));
      },

      applyMiniGameBonus: (baseReward, result) => {
        const extraGoldFromMult = Math.max(
          0,
          Math.floor(baseReward.gold * Math.max(1.0, result.goldMult)) - baseReward.gold
        );
        const addedGold = extraGoldFromMult + Math.max(0, Math.floor(result.bonusGold));
        const addedGears = Math.max(0, Math.floor(result.bonusGears));
        const addedPlates = Math.max(0, Math.floor(result.bonusPlates));
        const addedTomes = Math.max(0, Math.floor(result.bonusTomes));
        const addedChest = result.bonusChestTier;

        commit((prev) => {
          const nextChests = { ...prev.currencies.unopenedChests };
          if (addedChest) {
            nextChests[addedChest] += 1;
          }
          return {
            ...prev,
            currencies: {
              ...prev.currencies,
              gold: prev.currencies.gold + addedGold,
              gears: prev.currencies.gears + addedGears,
              steelPlates: prev.currencies.steelPlates + addedPlates,
              trainingTomes: prev.currencies.trainingTomes + addedTomes,
              unopenedChests: nextChests,
            },
          };
        });

        return { addedGold, addedGears, addedPlates, addedTomes, addedChest };
      },

      applyRewardedAdBonus: (extraGold, extraGears = 0) => {
        const safeGold = Math.max(0, Math.floor(extraGold));
        const safeGears = Math.max(0, Math.floor(extraGears));
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold + safeGold,
            gears: prev.currencies.gears + safeGears,
          },
          monetization: {
            ...prev.monetization,
            totalRewardedWatched: prev.monetization.totalRewardedWatched + 1,
          },
        }));
      },

      promoteChestViaAd: (fromTier) => {
        const s = get();
        const cost = computeChestPromoteCost(fromTier);
        if (
          s.currencies.unopenedChests[fromTier] <= 0 ||
          s.currencies.gold < cost.gold ||
          s.currencies.gears < cost.gears
        ) {
          return false;
        }
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold - cost.gold,
            gears: prev.currencies.gears - cost.gears,
            unopenedChests: {
              ...prev.currencies.unopenedChests,
              [fromTier]: Math.max(0, prev.currencies.unopenedChests[fromTier] - 1),
              [cost.toTier]: prev.currencies.unopenedChests[cost.toTier] + 1,
            },
          },
          monetization: {
            ...prev.monetization,
            totalRewardedWatched: prev.monetization.totalRewardedWatched + 1,
          },
        }));
        return true;
      },

      mergeChests: (fromTier) => {
        const s = get();
        if (s.currencies.unopenedChests[fromTier] < CHEST_MERGE_COUNT) return false;
        const toTier: 'rare' | 'legend' = fromTier === 'common' ? 'rare' : 'legend';
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            unopenedChests: {
              ...prev.currencies.unopenedChests,
              [fromTier]: Math.max(0, prev.currencies.unopenedChests[fromTier] - CHEST_MERGE_COUNT),
              [toTier]: prev.currencies.unopenedChests[toTier] + 1,
            },
          },
        }));
        return true;
      },

      recordCampaignClear: (stageCleared) => {
        const s = get();
        const safeStage = Math.max(6, Math.floor(stageCleared));
        const firstClear = !s.matchStats.campaignCleared;
        const bonusGold = firstClear ? 1000 : 0;
        const bonusGears = firstClear ? 10 : 0;
        const bonusLegendChest = firstClear ? 1 : 0;
        commit((prev) => ({
          ...prev,
          currencies: {
            ...prev.currencies,
            gold: prev.currencies.gold + bonusGold,
            gears: prev.currencies.gears + bonusGears,
            unopenedChests: {
              ...prev.currencies.unopenedChests,
              legend: prev.currencies.unopenedChests.legend + bonusLegendChest,
            },
          },
          matchStats: {
            ...prev.matchStats,
            campaignCleared: true,
            highestUnlockedStage: Math.max(prev.matchStats.highestUnlockedStage, safeStage + 1),
            bestEndlessStage: Math.max(prev.matchStats.bestEndlessStage, safeStage),
          },
        }));
        return { firstClear, bonusGold, bonusGears, bonusLegendChest };
      },

      resetAll: () => {
        const fresh = createInitialArenaSaveStateV3();
        const storage = getStorageSafe();
        try {
          storage?.removeItem(SAVE_STORAGE_KEY_V3);
          storage?.removeItem(SAVE_BACKUP_KEY_V3);
        } catch {
          // ignore
        }
        set(() => fresh);
        persistArenaSaveStateV3(fresh);
      },
    };
  });

  return store;
}
