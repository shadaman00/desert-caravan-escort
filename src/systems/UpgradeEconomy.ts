import {
  computeSupportStats,
  type CharacterId,
  type SupportCharacterId,
} from '@/data/rosterSynergyData';
import {
  CHARACTER_ORDER,
  CHEST_DROP_WEIGHTS,
  CHEST_DUPLICATE_GOLD_REFUNDS,
  CHEST_PROMOTE_COSTS,
  CHEST_PURCHASE_COSTS,
  GEAR_RARITY_META,
  GEAR_RARITY_ORDER,
  MAX_STAR_TIER,
  MAX_UPGRADE_LEVEL,
  type ChestPromoteCostSpec,
  type ChestPurchaseCostSpec,
  type ChestTier,
  type GearRarity,
  type GearSlot,
} from '@/data/upgradeItemData';

export interface MatchRewardSettlement {
  readonly won: boolean;
  readonly stagePlayed: number;
  readonly winStreakAfter: number;
  readonly bonusMult: number;
  readonly gold: number;
  readonly gears: number;
  readonly steelPlates: number;
  readonly trainingTomes: number;
  readonly chestTier: ChestTier | null;
  readonly milestoneUnlocks?: readonly string[];
}

export const STAGE_RECOMMENDED_LEVELS = [1, 2, 3, 5, 7, 9, 11, 13, 15, 18] as const;
export const DEFEAT_CONSOLATION_RATE = 0.35;

/**
 * Enemy-Tier Capped Growth: max allowed player upgrade level while challenged stage N is active.
 * Unlocks full MAX_UPGRADE_LEVEL once Stage 10 campaign is cleared.
 */
export function computeGrowthLevelCap(
  highestUnlockedStage: number,
  campaignCleared = false
): number {
  if (campaignCleared || highestUnlockedStage > STAGE_RECOMMENDED_LEVELS.length) {
    return MAX_UPGRADE_LEVEL;
  }
  const idx = Math.max(
    0,
    Math.min(STAGE_RECOMMENDED_LEVELS.length - 1, Math.floor(highestUnlockedStage) - 1)
  );
  return Math.min(MAX_UPGRADE_LEVEL, STAGE_RECOMMENDED_LEVELS[idx] + 1);
}

export interface UpgradeCostBreakdown {
  readonly gold: number;
  readonly gears: number;
  readonly steelPlates: number;
  readonly maxed: boolean;
  readonly cappedByStage?: boolean;
}

export interface PromoteCostBreakdown {
  readonly gears: number;
  readonly tomes: number;
  readonly maxed: boolean;
}

export interface ChestRollResult {
  readonly targetChar: CharacterId;
  readonly slot: GearSlot;
  readonly rarity: GearRarity;
}

export interface HeroUpgradePreview {
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly atkBefore: number;
  readonly atkAfter: number;
  readonly defBefore: number;
  readonly defAfter: number;
  readonly starBefore: number;
  readonly starAfter: number;
  readonly synergyScaleBefore: number;
  readonly synergyScaleAfter: number;
}

export function computeChestPromoteCost(fromTier: 'common' | 'rare'): ChestPromoteCostSpec {
  return CHEST_PROMOTE_COSTS[fromTier];
}

export function computeChestPurchaseCost(tier: 'common' | 'rare'): ChestPurchaseCostSpec {
  return CHEST_PURCHASE_COSTS[tier];
}

export function getChestDuplicateGoldRefund(tier: ChestTier): number {
  return CHEST_DUPLICATE_GOLD_REFUNDS[tier];
}

export function computeHeroUpgradePreview(
  id: CharacterId,
  currentLevel: number,
  currentStar: number,
  gear?: { readonly weaponRarity: GearRarity; readonly trinketRarity: GearRarity }
): HeroUpgradePreview {
  const lv = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.floor(currentLevel)));
  const nextLv = Math.min(MAX_UPGRADE_LEVEL, lv + 1);
  const weaponMult = gear ? getGearStatMultiplier(gear.weaponRarity) : 1.0;
  const trinketMult = gear ? getGearStatMultiplier(gear.trinketRarity) : 1.0;

  const evalStats = (targetLv: number) => {
    if (id === 'kasim') {
      return {
        hp: Math.round((520 + (targetLv - 1) * 60) * trinketMult),
        atk: Math.round((30 + (targetLv - 1) * 4.5) * weaponMult),
        def: Math.round((14 + (targetLv - 1) * 1.4) * trinketMult),
      };
    }
    const base = computeSupportStats(id as SupportCharacterId, targetLv, 'PLAYER', 1);
    return {
      hp: Math.round(base.hp * trinketMult),
      atk: Math.round(base.atk * weaponMult),
      def: Math.round(base.def * trinketMult),
    };
  };

  const before = evalStats(lv);
  const after = evalStats(nextLv);
  const starBefore = Math.max(1, Math.min(MAX_STAR_TIER, Math.floor(currentStar)));
  const starAfter = Math.min(MAX_STAR_TIER, starBefore + 1);

  return {
    hpBefore: before.hp,
    hpAfter: after.hp,
    atkBefore: before.atk,
    atkAfter: after.atk,
    defBefore: before.def,
    defAfter: after.def,
    starBefore,
    starAfter,
    synergyScaleBefore: 100 + 15 * (starBefore - 1),
    synergyScaleAfter: 100 + 15 * (starAfter - 1),
  };
}

/**
 * Rebalanced Match Reward Settlement Formula:
 * Gold_win = floor((180 + 75*(K - 1)) * (1 + 0.10 * min(W_streak, 5)))
 * Gears_win = 3 + floor(K / 2)
 * Defeat: 35% Gold consolation, 1 gear, 0 items/chests.
 */
export function computeMatchReward(
  stageTier: number,
  winStreak: number,
  won: boolean,
  bonusMult = 1.0
): MatchRewardSettlement {
  const k = Math.max(1, Math.floor(stageTier));
  const safeMult = Math.max(0.5, bonusMult);

  if (!won) {
    const baseLossRef = Math.floor(180 + 75 * (k - 1));
    return {
      won: false,
      stagePlayed: k,
      winStreakAfter: 0,
      bonusMult: 1.0,
      gold: Math.max(1, Math.floor(baseLossRef * DEFEAT_CONSOLATION_RATE)),
      gears: 1,
      steelPlates: 0,
      trainingTomes: 0,
      chestTier: null,
    };
  }

  const clampedStreak = Math.max(0, Math.min(5, Math.floor(winStreak)));
  const streakMult = 1 + 0.1 * clampedStreak;
  const baseWinGold = Math.floor((180 + 75 * (k - 1)) * streakMult);
  const gold = Math.floor(baseWinGold * safeMult);
  const baseGears = 3 + Math.floor(k / 2);
  const gears = Math.max(
    1,
    Math.floor(baseGears * (safeMult > 1 ? Math.max(1, safeMult * 0.75) : 1))
  );
  const steelPlates = 0;
  const trainingTomes = 0;
  const chestTier: ChestTier = k % 3 === 0 ? 'rare' : 'common';

  return {
    won: true,
    stagePlayed: k,
    winStreakAfter: winStreak + 1,
    bonusMult: safeMult,
    gold,
    gears,
    steelPlates,
    trainingTomes,
    chestTier,
  };
}

/**
 * Wagon 3-part upgrade cost (v6.0 2-currency): floor(85 * 1.16^(L-1)) Gold + ancient gears on every 5-level breakthrough.
 */
export function computeWagonUpgradeCost(
  currentLevel: number,
  discountActive = false,
  maxCapLv?: number
): UpgradeCostBreakdown {
  const lv = Math.max(1, Math.floor(currentLevel));
  if (lv >= MAX_UPGRADE_LEVEL) {
    return { gold: 0, gears: 0, steelPlates: 0, maxed: true, cappedByStage: false };
  }
  const baseGold = Math.floor(85 * Math.pow(1.16, lv - 1));
  const gold = discountActive ? Math.floor((baseGold * 7) / 10) : baseGold;
  const nextLv = lv + 1;
  const gears = nextLv % 5 === 0 ? Math.max(1, Math.floor(nextLv / 5)) : 0;
  const cappedByStage = maxCapLv !== undefined && lv >= maxCapLv;
  return { gold, gears, steelPlates: 0, maxed: false, cappedByStage };
}

/**
 * Hero level-up cost: floor(70 * 1.15^(L-1)) Gold.
 */
export function computeHeroLevelCost(
  currentLevel: number,
  discountActive = false,
  maxCapLv?: number
): UpgradeCostBreakdown {
  const lv = Math.max(1, Math.floor(currentLevel));
  if (lv >= MAX_UPGRADE_LEVEL) {
    return { gold: 0, gears: 0, steelPlates: 0, maxed: true, cappedByStage: false };
  }
  const baseGold = Math.floor(70 * Math.pow(1.15, lv - 1));
  const gold = discountActive ? Math.floor((baseGold * 7) / 10) : baseGold;
  const cappedByStage = maxCapLv !== undefined && lv >= maxCapLv;
  return { gold, gears: 0, steelPlates: 0, maxed: false, cappedByStage };
}

/**
 * Hero star promotion cost (1★ -> 5★) consuming ancient gears only (v6.0 2-currency).
 * 1★→2★: 3, 2★→3★: 5, 3★→4★: 9, 4★→5★: 16
 */
export function computeHeroPromoteCost(currentStar: number): PromoteCostBreakdown {
  const star = Math.max(1, Math.floor(currentStar));
  if (star >= MAX_STAR_TIER) {
    return { gears: 0, tomes: 0, maxed: true };
  }
  return {
    gears: Math.round(3 * Math.pow(1.75, star - 1)),
    tomes: 0,
    maxed: false,
  };
}

export function getGearStatMultiplier(rarity: GearRarity): number {
  return 1 + GEAR_RARITY_META[rarity].statBonusPct;
}

export function isRarityHigher(candidate: GearRarity, current: GearRarity): boolean {
  return GEAR_RARITY_ORDER.indexOf(candidate) > GEAR_RARITY_ORDER.indexOf(current);
}

export function rollChestGearReward(
  tier: ChestTier,
  rarityRoll01: number,
  charRoll01: number,
  slotRoll01: number
): ChestRollResult {
  const weights = CHEST_DROP_WEIGHTS[tier];
  const r = Math.max(0, Math.min(0.999999, rarityRoll01));

  let rarity: GearRarity = 'LEGEND';
  if (r < weights.common) rarity = 'COMMON';
  else if (r < weights.common + weights.rare) rarity = 'RARE';
  else if (r < weights.common + weights.rare + weights.epic) rarity = 'EPIC';

  const charIdx = Math.min(
    CHARACTER_ORDER.length - 1,
    Math.max(0, Math.floor(Math.max(0, Math.min(0.999999, charRoll01)) * CHARACTER_ORDER.length))
  );
  const slot: GearSlot = slotRoll01 < 0.5 ? 'weapon' : 'trinket';

  return {
    targetChar: CHARACTER_ORDER[charIdx],
    slot,
    rarity,
  };
}

/**
 * Computes overall Caravan + 5-Hero Squad Combat Power (CP) for Camp & Title HUD display.
 */
export function computeSquadCombatPower(input: {
  wagon: { armorLv: number; engineLv: number; turretLevels: Record<string, number> };
  starTiers: Record<CharacterId, number>;
  squadGear: Record<CharacterId, { level: number; weaponRarity: GearRarity; trinketRarity: GearRarity }>;
}): number {
  const turretSum =
    (input.wagon.turretLevels.HARPOON ?? 1) +
    (input.wagon.turretLevels.LASER ?? 1) +
    (input.wagon.turretLevels.MORTAR ?? 1);
  let cp = input.wagon.armorLv * 95 + input.wagon.engineLv * 65 + turretSum * 55;

  for (let i = 0; i < CHARACTER_ORDER.length; i++) {
    const id = CHARACTER_ORDER[i];
    const gear = input.squadGear[id];
    const star = input.starTiers[id] ?? 1;
    const gearMult =
      (getGearStatMultiplier(gear.weaponRarity) + getGearStatMultiplier(gear.trinketRarity)) * 0.5;
    cp += Math.round((85 + gear.level * 36 + star * 70) * gearMult);
  }
  return cp;
}
