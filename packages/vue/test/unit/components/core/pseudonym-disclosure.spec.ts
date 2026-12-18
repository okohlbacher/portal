import { flushPromises } from '@vue/test-utils';
import { ToastManager, provideToastManager } from '@vuecs/overlays';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { DPseudonymDisclosure } from '../../../../src';
import { mountComponent } from '../../../../src/testing';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('DPseudonymDisclosure', () => {
    it('reveals the pseudonym on request and copies it', async () => {
        const writeText = vi.fn(async () => {});

        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

        const manager = new ToastManager();
        const { wrapper } = mountComponent(DPseudonymDisclosure, { pseudonym: 'psn-0001-abc' }, {}, { onApp: (app) => provideToastManager(manager, app) });

        await flushPromises();

        const toggle = wrapper.get('button[aria-expanded]');
        const region = wrapper.get(`#${toggle.attributes('aria-controls')}`);

        expect(toggle.text()).toBe('Pseudonym anzeigen');
        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect((region.element as HTMLElement).style.display).toBe('none');

        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect((region.element as HTMLElement).style.display).toBe('');
        expect(region.get('code').text()).toBe('psn-0001-abc');

        await region.findAll('button').find((button) => button.text() === 'Pseudonym kopieren')!.trigger('click');
        await flushPromises();
        expect(writeText).toHaveBeenCalledWith('psn-0001-abc');
    });
});
