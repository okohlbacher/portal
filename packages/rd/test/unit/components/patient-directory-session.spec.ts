import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { defineComponent } from 'vue';
import {
    afterEach,
    expect,
    it,
    vi,
} from 'vitest';
import Page from '../../../src/runtime/pages/query/[id].vue';
import { mountModuleComponent } from '../../utils';
import * as nuxt from '../../utils/nuxt';

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

it.each([
    ['/rd/patients?page=2&sort=-age', 'PSN /#A', '/rd/patients/PSN%20%2F%23A'],
    [undefined, 'PSN /#A', '/rd/'],
    ['https://outside.test/rd/patients', 'PSN /#A', '/rd/'],
    ['/rd/patientsX', 'PSN /#A', '/rd/'],
    ['/rd/patients', undefined, '/rd/'],
    ['/rd/patients', ['patient'], '/rd/'],
    [['/rd/patients'], 'patient', '/rd/'],
])('handles an expired session with return %s and patient %s', async (from, patientId, path) => {
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { id: 'expired', patientId }, query: { from } } as never);
    nuxt.navigateTo.mockClear();

    const runWithContext = vi.fn((fn: () => unknown) => fn());

    vi.spyOn(nuxt, 'useNuxtApp').mockReturnValue({ runWithContext } as never);

    const Subject = defineComponent({
        setup() {
            const setup = Page.setup as (props: unknown, ctx: unknown) => Promise<unknown>;

            void setup({}, {});

            return () => null;
        },
    });

    mountModuleComponent(Subject, {}, { 'GET /rd/queries/expired': () => fakeResponse(404) });
    await flushPromises();

    if (path === '/rd/') {
        expect(nuxt.navigateTo).toHaveBeenCalledExactlyOnceWith({ path });
    } else {
        expect(nuxt.navigateTo).toHaveBeenCalledExactlyOnceWith({ path }, { replace: true });
    }

    expect(runWithContext).toHaveBeenCalledOnce();
});
