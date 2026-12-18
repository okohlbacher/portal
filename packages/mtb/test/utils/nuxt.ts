import { vi } from 'vitest';
import { defineComponent } from 'vue';

export const definePageMeta = vi.fn();
export const useRoute = () => ({ params: { id: 'q-1', patientId: 'MTB-Q1' }, query: {} });
export const navigateTo = vi.fn();
export const useHead = vi.fn();
export const useNuxtApp = () => ({ runWithContext: <T>(fn: () => T): T => fn() });
export const createError = () => new Error('Route error');
export const defineNuxtComponent = defineComponent;
