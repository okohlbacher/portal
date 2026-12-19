import type { Store } from '@authup/client-web-kit';
import { StoreAuthStatus } from '@authup/client-web-kit';
import type { ModuleMeta } from '@dnpm-dip/vue';
import { PageMetaKey } from '@dnpm-dip/vue';
import { expect, it, vi } from 'vitest';
import mtb from '../../../mtb/src/runtime/plugins/register';
import rd from '../../../rd/src/runtime/plugins/register';
import { Navigation } from '../../core/navigation/module';

vi.mock('nuxt/app', () => ({ defineNuxtPlugin: (plugin: unknown) => plugin }));

it.each([['mtb', mtb], ['rd', rd]] as const)('shows the %s directory sidebar entry only with its permission', async (uc, plugin) => {
    let module: ModuleMeta | undefined;

    await plugin.setup!({
        callHook: async (_name: string, value: ModuleMeta) => {
            module = value; 
        }, 
    } as never);
    expect(module!.navigationItems?.map((item) => item.name)).toEqual([
        'Suche', 
        'Eigene Fälle', 
        'Validierungsmeldungen',
    ]);
    expect(module!.navigationItems?.[1]).toMatchObject({
        url: 'patients',
        icon: 'fa6-solid:users',
        meta: { [PageMetaKey.REQUIRED_PERMISSIONS]: [`${uc}_patient_directory_read`] },
    });

    let allowed = false;
    const evaluate = vi.fn(async ({ name }: { name: string[] }) => {
        if (name.includes(`${uc}_patient_directory_read`) && !allowed) {
            throw new Error('Denied');
        }
    });
    const navigation = new Navigation({
        status: StoreAuthStatus.AUTHENTICATED,
        userId: 'user',
        resolve: async () => {},
        permissionEvaluator: { preEvaluateOneOf: evaluate },
    } as unknown as Store);

    navigation.addSideElements(uc, module!.navigationItems!);
    expect((await navigation.getSideItems(uc)).map((item) => item.name)).toEqual(['Suche', 'Validierungsmeldungen']);
    allowed = true;
    expect((await navigation.getSideItems(uc)).map((item) => item.name)).toEqual(['Suche', 'Eigene Fälle', 'Validierungsmeldungen']);
});
