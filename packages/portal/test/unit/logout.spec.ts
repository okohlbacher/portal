// @vitest-environment happy-dom
import type * as Authup from '@authup/client-web-kit';
import type * as PortalVue from '@dnpm-dip/vue';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { 
    afterEach, 
    expect, 
    it, 
    vi, 
} from 'vitest';
import Logout from '../../pages/logout.vue';

const {
    reset, 
    logout, 
    navigateTo, 
    session, 
} = vi.hoisted(() => ({
    reset: vi.fn(),
    logout: vi.fn(async () => {}),
    navigateTo: vi.fn(),
    session: { idToken: undefined as string | undefined },
}));

vi.mock('nuxt/app', async () => ({
    defineNuxtComponent: (await import('vue')).defineComponent,
    definePageMeta: () => {},
    useRuntimeConfig: () => ({ public: {} }),
    navigateTo,
}));

vi.mock('@authup/client-web-kit', async (importOriginal) => ({
    ...await importOriginal<typeof Authup>(),
    injectStore: () => ({
        get idToken() {
            return session.idToken; 
        },
        logout, 
    }),
    injectHTTPClient: () => ({ getBaseURL: () => 'https://idp.example/auth/' }),
}));

vi.mock('@dnpm-dip/vue', async (importOriginal) => ({
    ...await importOriginal<typeof PortalVue>(),
    usePatientDirectoryStore: () => ({ reset }),
}));

enableAutoUnmount(afterEach);
afterEach(() => vi.clearAllMocks());

it.each([undefined, 'id-token'])('clears the directory before logout with id token %s', async (idToken) => {
    session.idToken = idToken;
    window.location.href = 'https://portal.example/logout';
    mount(Logout);
    await flushPromises();
    expect(reset).toHaveBeenCalledOnce();
    expect(logout).toHaveBeenCalledOnce();
    expect(reset.mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0]!);

    if (idToken) {
        expect(new URL(window.location.href).searchParams.get('id_token_hint')).toBe(idToken);
    } else {
        expect(navigateTo).toHaveBeenCalledWith({ path: '/login' });
    }
});
