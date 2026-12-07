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
    ['/mtb/patients?page=2&sort=-age', 'PSN /#A', '/mtb/patients/PSN%20%2F%23A'],
    [undefined, 'PSN /#A', '/mtb/'],
    ['https://outside.test/mtb/patients', 'PSN /#A', '/mtb/'],
    ['/mtb/patientsX', 'PSN /#A', '/mtb/'],
    ['/mtb/patients', undefined, '/mtb/'],
    ['/mtb/patients', ['patient'], '/mtb/'],
    [['/mtb/patients'], 'patient', '/mtb/'],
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

    mountModuleComponent(Subject, {}, { 'GET /mtb/queries/expired': () => fakeResponse(404) });
    await flushPromises();

    if (path === '/mtb/') {
        expect(nuxt.navigateTo).toHaveBeenCalledExactlyOnceWith({ path });
    } else {
        expect(nuxt.navigateTo).toHaveBeenCalledExactlyOnceWith({ path }, { replace: true });
    }

    expect(runWithContext).toHaveBeenCalledOnce();
});
