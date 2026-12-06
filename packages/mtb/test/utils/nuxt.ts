import { vi } from 'vitest';

export const definePageMeta = vi.fn();
export const useRoute = () => ({ params: { id: 'q-1', patientId: 'MTB-Q1' }, query: {} });
export const navigateTo = vi.fn();
export const useNuxtApp = () => ({ runWithContext: <T>(fn: () => T): T => fn() });
export const createError = () => new Error('Route error');
