import { describe, expect, it } from 'vitest';
import { canSeeChart, canSeeNavItem, NAV_ITEMS } from '../navigation';
import { UserRole } from '../../../types';

const visible = (role?: UserRole) => NAV_ITEMS.filter((item) => canSeeNavItem(item, role)).map((item) => item.to);

describe('navigation by role', () => {
  it('keeps the chart away from reception and patients', () => {
    expect(visible(UserRole.RECEPTIONIST)).not.toContain('/evolutions');
    expect(visible(UserRole.PATIENT)).not.toContain('/evolutions');
    expect(canSeeChart(UserRole.RECEPTIONIST)).toBe(false);
  });

  it('shows the chart to owners, professionals and admins', () => {
    for (const role of [UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.ADMIN]) {
      expect(visible(role)).toContain('/evolutions');
      expect(canSeeChart(role)).toBe(true);
    }
  });
});
