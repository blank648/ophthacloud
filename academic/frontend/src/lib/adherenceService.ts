import { apiRequest } from './apiClient';
import type { AdherenceSummaryResponse, ConfirmDoseRequest, ConfirmDoseResponse, TodayAdherenceResponse } from '../types/api';

export const adherenceService = {
  today: (signal?: AbortSignal) =>
    apiRequest<TodayAdherenceResponse>('/adherence/today', { signal }),
  confirm: (request: ConfirmDoseRequest) =>
    apiRequest<ConfirmDoseResponse>('/adherence/confirm', {
      method: 'POST',
      body: JSON.stringify(request),
    }),
  summary: (patientId: string, from: string, to: string, page: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ from, to, page: String(page), size: '20' });
    return apiRequest<AdherenceSummaryResponse>(`/adherence/${encodeURIComponent(patientId)}/summary?${params}`, { signal });
  },
};
