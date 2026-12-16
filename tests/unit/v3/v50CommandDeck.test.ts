import { describe, expect, it } from 'vitest';
import {
  computeResourceCostItem,
  formatActionCostChipText,
  shouldShowSupplyDrawerChip,
} from '@/ui/ActionCostButton';

describe('v5.0 Command Deck — ActionCostButton & Tiered Visibility Logic', () => {
  it('computes exact remaining & zero shortfall when currency is sufficient', () => {
    const item = computeResourceCostItem('gold', 9947, 49);
    expect(item).toEqual({
      key: 'gold',
      have: 9947,
      cost: 49,
      remain: 9898,
      sufficient: true,
      shortfall: 0,
    });
    expect(formatActionCostChipText(item, false)).toBe('보유 9,947 → 9,898 (-49)');
    expect(formatActionCostChipText(item, true)).toBe('9,947→9,898 (-49)');
  });

  it('computes exact shortfall & insufficient formatting when currency is short', () => {
    const item = computeResourceCostItem('gears', 2, 3);
    expect(item).toEqual({
      key: 'gears',
      have: 2,
      cost: 3,
      remain: 0,
      sufficient: false,
      shortfall: 1,
    });
    expect(formatActionCostChipText(item, false)).toBe('보유 2 / 3 (부족 1)');
    expect(formatActionCostChipText(item, true)).toBe('2/3 (부족 1)');
  });

  it('hides Supply Drawer chip when both unopened chests and daily free draws are 0', () => {
    expect(shouldShowSupplyDrawerChip(0, 0)).toBe(false);
    expect(shouldShowSupplyDrawerChip(1, 0)).toBe(true);
    expect(shouldShowSupplyDrawerChip(0, 2)).toBe(true);
    expect(shouldShowSupplyDrawerChip(3, 1)).toBe(true);
  });
});
