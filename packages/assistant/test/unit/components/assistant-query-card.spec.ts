import { mountComponent } from '@dnpm-dip/vue/testing';
import { VCButton } from '@vuecs/button';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { RouterLinkStub } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import AssistantQueryCard from '../../../src/runtime/components/AssistantQueryCard.vue';
import type { IQueryCard } from '../../../src/runtime/shared/types';

const mounted: VueWrapper[] = [];

function createCard(extra: Partial<IQueryCard> = {}): IQueryCard {
    return {
        useCase: 'rd',
        handle: 'q1',
        queryId: 'query-1',
        statement: 'Fälle mit Marfan-Syndrom',
        criteria: [
            {
                label: 'Diagnose',
                values: ['Marfan-Syndrom'],
                operator: 'or',
            },
        ],
        count: 12,
        total: 100,
        url: '/rd/query/query-1',
        expiresAt: '2030-01-01T00:00:00.000Z',
        ...extra,
    };
}

function mountCard(card: IQueryCard) {
    const result = mountComponent(AssistantQueryCard, { card }, {}, { onApp: (app) => app.component('NuxtLink', RouterLinkStub) });

    mounted.push(result.wrapper);

    return result;
}

describe('AssistantQueryCard', () => {
    afterEach(() => {
        mounted.splice(0).forEach((wrapper) => wrapper.unmount());
        vi.useRealTimers();
    });

    it('hides the query link for zero matches', () => {
        const { wrapper } = mountCard(createCard({
            queryId: '',
            count: 0,
            url: '',
        }));

        expect(wrapper.text()).toContain('Keine Treffer – es wurde keine Abfrage angelegt.');
        expect(wrapper.findComponent(VCButton).exists()).toBe(false);
    });

    it('shows the expiry line instead of the link after expiresAt', () => {
        const { wrapper } = mountCard(createCard({ expiresAt: '2000-01-01T00:00:00.000Z' }));

        expect(wrapper.text()).toContain('Die Abfrage-Sitzung ist abgelaufen. Stellen Sie die Frage erneut, um sie neu anzulegen.');
        expect(wrapper.findComponent(VCButton).exists()).toBe(false);
    });

    it('links to the query while the session is valid', () => {
        const { wrapper } = mountCard(createCard());

        expect(wrapper.text()).toContain('Marfan-Syndrom');
        expect(wrapper.findComponent(VCButton).text()).toContain('Im Abfragebereich öffnen');
    });

    it('opens the query page in a new tab, so the chat stays open', () => {
        const { wrapper } = mountCard(createCard());
        const link = wrapper.find('a');

        expect(link.attributes('target')).toBe('_blank');
        expect(link.attributes('rel')).toBe('noopener');
        expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/rd/query/query-1');
    });

    it('switches to the expiry line exactly at expiresAt and back when the card is refreshed', async () => {
        vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00.000Z') });

        const { wrapper } = mountCard(createCard({ expiresAt: '2026-01-01T10:00:01.500Z' }));

        await vi.advanceTimersByTimeAsync(1499);
        expect(wrapper.findComponent(VCButton).exists()).toBe(true);

        await vi.advanceTimersByTimeAsync(1);
        expect(wrapper.text()).toContain('Die Abfrage-Sitzung ist abgelaufen.');

        await wrapper.setProps({ card: createCard({ expiresAt: '2026-01-01T10:10:00.000Z' }) });
        expect(wrapper.findComponent(VCButton).exists()).toBe(true);

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(wrapper.text()).toContain('Die Abfrage-Sitzung ist abgelaufen.');
    });

    // Browser timers stop while the computer sleeps, so the timeout at expiresAt can fire long after it.
    it.each([
        ['the page becomes visible', () => document.dispatchEvent(new Event('visibilitychange'))],
        ['the window gets focus', () => window.dispatchEvent(new Event('focus'))],
    ])('re-checks the expiry when %s after the timer was held back', async (_name, wake) => {
        vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00.000Z') });

        const { wrapper } = mountCard(createCard({ expiresAt: '2026-01-01T10:10:00.000Z' }));

        vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'));
        wake();
        await nextTick();

        expect(wrapper.text()).toContain('Die Abfrage-Sitzung ist abgelaufen.');
        expect(wrapper.findComponent(VCButton).exists()).toBe(false);
    });

    it('does not open a query whose session expired while the timer was held back', async () => {
        vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00.000Z') });

        const { wrapper } = mountCard(createCard({ expiresAt: '2026-01-01T10:10:00.000Z' }));
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });

        vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'));
        wrapper.find('a').element.dispatchEvent(click);
        await nextTick();

        expect(click.defaultPrevented).toBe(true);
        expect(wrapper.text()).toContain('Die Abfrage-Sitzung ist abgelaufen.');
    });

    it('opens a query whose session is still valid', () => {
        const { wrapper } = mountCard(createCard());
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });

        wrapper.find('a').element.dispatchEvent(click);

        expect(click.defaultPrevented).toBe(false);
    });
});
