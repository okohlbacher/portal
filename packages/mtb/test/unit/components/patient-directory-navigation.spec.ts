import type { ModuleMeta } from '@dnpm-dip/vue';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { VCNavItems } from '@vuecs/navigation';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
    afterEach,
    expect,
    it,
    vi,
} from 'vitest';
import register from '../../../src/runtime/plugins/register';

vi.mock('#imports', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    defineNuxtPlugin: (plugin: unknown) => plugin,
}));

enableAutoUnmount(afterEach);

it('activates only the directory navigation item on a patient link', async () => {
    let meta: ModuleMeta;
    const plugin = register as unknown as { setup: (nuxt: unknown) => Promise<void> };

    await plugin.setup({
        callHook: (_name: string, value: ModuleMeta) => {
            meta = value;
        },
    });

    const items = meta!.navigationItems!.map((item) => ({ ...item, url: `/mtb/${item.url}` }));

    expect(items.find((item) => item.name === 'Eigene Fälle')?.activeMatch).toBe('/mtb/patients');

    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] });

    await router.push('/mtb/patients/PSN%20%23A');

    const { wrapper } = mountComponent(VCNavItems, { data: items }, {}, {
        onApp: (app) => {
            app.use(router);
        },
    });

    await flushPromises();
    expect(wrapper.findAll('a[data-active]')).toHaveLength(1);
    expect(wrapper.get('a[data-active]').text()).toBe('Eigene Fälle');
});
