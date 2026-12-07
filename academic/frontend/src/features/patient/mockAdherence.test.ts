import { describe, expect, it } from 'vitest';
import { createMockAdherence } from './mockAdherence';

describe('patient dashboard mock contract', () => {
  it('confirms the exact scheduled dose once and advances to the next unconfirmed dose', async () => {
    const service = createMockAdherence(null);
    const first = service.today().nextDose!;
    const request = { planId: first.planId, scheduledFor: first.scheduledFor };
    const [result, duplicate] = await Promise.all([service.confirm(request), service.confirm(request)]);

    expect(duplicate).toEqual(result);
    expect(service.today()).toMatchObject({ confirmedToday: 1, totalPoints: 10, dailyProgressPercent: 50 });
    const next = service.today().nextDose!;
    expect(next.scheduledFor).not.toBe(first.scheduledFor);
    await service.confirm({ planId: next.planId, scheduledFor: next.scheduledFor });
    expect(service.today()).toMatchObject({ nextDose: null, confirmedToday: 2, dailyProgressPercent: 100, currentStreak: 1 });
  });
});
