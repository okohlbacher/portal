import { mountComponent } from '@dnpm-dip/vue/testing';
import type { DOMWrapper } from '@vue/test-utils';
import {
    describe,
    expect,
    it,
} from 'vitest';
import AssistantAnswer from '../../../src/runtime/components/AssistantAnswer.vue';

const HIDDEN_NOTE = ' (nicht in den abgerufenen Daten gefunden)';

function markedNumbers(wrapper: { findAll: (selector: string) => DOMWrapper<Element>[] }) {
    return wrapper.findAll('mark').map((mark) => mark.text().replace(HIDDEN_NOTE, ''));
}

describe('AssistantAnswer', () => {
    it('escapes model text and marks every unverified number', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: '<script>alert("unsafe")</script>\n\n**2** von 10\n- 2 Fälle',
            unverifiedNumbers: ['2'],
            model: 'test-model',
            durationMs: 1500,
        });

        expect(wrapper.find('script').exists()).toBe(false);
        expect(wrapper.html()).toContain('&lt;script&gt;');
        expect(wrapper.find('strong').text()).toBe('2');

        const marks = wrapper.findAll('mark');

        expect(marks).toHaveLength(2);
        expect(marks.every((mark) => mark.attributes('title') === 'Diese Angabe kommt in den abgerufenen Daten nicht vor.')).toBe(true);
        expect(wrapper.findAll('li')).toHaveLength(1);
        expect(wrapper.text()).toContain('test-model');
        expect(wrapper.text()).toContain('1,5 s');
    });

    it('marks whole numbers only, not digits inside larger numbers', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: '102 Fälle, davon 10 mit 10.329, ICD-10 und 1,10 %',
            unverifiedNumbers: ['10'],
            model: 'test-model',
            durationMs: 1000,
        });

        expect(markedNumbers(wrapper)).toEqual(['10']);
    });

    it('marks a dot decimal reported as one token as a whole', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: 'Der Frauenanteil liegt bei 47.9 %. Das sind 6.8 % aller 4.580 Patienten.',
            unverifiedNumbers: ['47.9', '6.8'],
        });

        expect(markedNumbers(wrapper)).toEqual(['47.9', '6.8']);
    });

    it('marks unverified dates as written, including spaced and month forms', () => {
        const unverified = ['31.02.2026', '31. Januar 2025', 'Februar 2026', '02/2026'];
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: 'Beschluss vom 31.02.2026, Erstdiagnose am 31. Januar 2025.\n- Therapie seit Februar 2026 (02/2026), Kontrolle 2027.',
            unverifiedNumbers: unverified,
        });

        expect(markedNumbers(wrapper)).toEqual(unverified);
    });

    it('tells screen readers and touch users which numbers are unverified', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: 'Es gibt 13 Patienten, davon 47.9 % Frauen.',
            unverifiedNumbers: ['13', '47.9'],
        });

        expect(wrapper.findAll('mark').map((mark) => mark.text())).toEqual([`13${HIDDEN_NOTE}`, `47.9${HIDDEN_NOTE}`]);
        expect(wrapper.findAll('mark .sr-only')).toHaveLength(2);
        expect(wrapper.text()).toContain('Markierte Zahlen wurden in den abgerufenen Daten nicht gefunden: 13; 47.9');
    });

    it('lists comma decimals so that they cannot be read as two numbers', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: 'Der Anteil liegt bei 3,0 % von 13 Patienten.',
            unverifiedNumbers: ['3,0', '13'],
        });

        expect(markedNumbers(wrapper)).toEqual(['3,0', '13']);
        expect(wrapper.text()).toContain('Markierte Zahlen wurden in den abgerufenen Daten nicht gefunden: 3,0; 13');
    });

    it('shows no unverified-number line when every number was found', () => {
        const { wrapper } = mountComponent(AssistantAnswer, {
            text: 'Es gibt 13 Patienten.',
            unverifiedNumbers: [],
        });

        expect(wrapper.text()).not.toContain('Markierte Zahlen');
    });

    it('marks unverified numbers in browsers without RegExp.escape', () => {
        const descriptor = Object.getOwnPropertyDescriptor(RegExp, 'escape');

        Reflect.deleteProperty(RegExp, 'escape');

        try {
            const { wrapper } = mountComponent(AssistantAnswer, {
                text: 'Es gibt 13 Patienten (4.5 %).',
                unverifiedNumbers: ['13', '4.5'],
            });

            expect(markedNumbers(wrapper)).toEqual(['13', '4.5']);
        } finally {
            if (descriptor) {
                Object.defineProperty(RegExp, 'escape', descriptor);
            }
        }
    });
});
