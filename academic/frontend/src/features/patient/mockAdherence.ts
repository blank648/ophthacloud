import fixture from '../../mocks/adherence.mock.json';
import type { ConfirmDoseRequest, ConfirmDoseResponse, TodayAdherenceResponse } from '../../types/api';

export function createMockAdherence(scenario: string | null) {
  const initial = scenario === 'done' ? fixture.today.all_done_today
    : scenario === 'empty' ? fixture.today.no_active_plan : fixture.today.has_next_dose;
  let today: TodayAdherenceResponse = structuredClone(initial) as TodayAdherenceResponse;
  const confirmations = new Map<string, ConfirmDoseResponse>();

  return {
    today: (_signal?: AbortSignal) => today,
    async confirm(request: ConfirmDoseRequest): Promise<ConfirmDoseResponse> {
      const key = JSON.stringify([request.planId, request.scheduledFor]);
      const previous = confirmations.get(key);
      if (previous) return previous;

      const next = today.nextDose;
      if (!next || next.planId !== request.planId || next.scheduledFor !== request.scheduledFor) {
        throw new Error('Doza nu mai este disponibilă pentru confirmare.');
      }

      // The fixture uses a fixed demonstration day and simulates an on-time confirmation.
      const confirmedAt = new Date(Date.parse(next.scheduledFor) + 5 * 60_000).toISOString();
      const confirmedToday = today.confirmedToday + 1;
      const response: ConfirmDoseResponse = {
        status: 'CONFIRMED_ON_TIME',
        confirmedAt,
        confirmedToday,
        expectedToday: today.expectedToday,
        dailyProgressPercent: Math.round(confirmedToday * 100 / today.expectedToday),
        currentStreak: confirmedToday === today.expectedToday ? 1 : today.currentStreak,
        forgivenessShields: fixture.confirm.response.forgivenessShields,
        totalPoints: today.totalPoints + 10,
        rewardsSwitchEnabled: today.rewardsSwitchEnabled,
      };
      const doses = today.doses.map(dose =>
        dose.planId === request.planId && dose.scheduledFor === request.scheduledFor
          ? { ...dose, status: response.status, confirmedAt }
          : dose,
      );
      today = {
        ...today,
        doses,
        nextDose: doses.find(dose => dose.confirmedAt === null) ?? null,
        confirmedToday: response.confirmedToday,
        dailyProgressPercent: response.dailyProgressPercent,
        currentStreak: response.currentStreak,
        totalPoints: response.totalPoints,
      };
      confirmations.set(key, response);
      return response;
    },
  };
}
