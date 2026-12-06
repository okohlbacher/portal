import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { type VueWrapper, flushPromises } from '@vue/test-utils';
import { DSimilarityEntryButton } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import RQueryPatientMatch from '../../../src/runtime/components/core/RQueryPatientMatch.vue';
import type { PatientMatch } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';
import config from '@similarity-fixtures/rd-config.json';

enableAutoUnmount(afterEach);

function createPatientMatch(extra: Partial<PatientMatch> = {}) : PatientMatch {
    return {
        id: 'p-1',
        gender: { code: 'male', display: 'Männlich' },
        age: { value: 42, unit: 'Years' },
        vitalStatus: { code: 'alive', display: 'Lebend' },
        matchingCriteria: {
            diagnoses: [{ code: 'ORPHA:98896' }],
            hpoTerms: [{ code: 'HP:0001250' }],
        },
        ...extra,
    };
}

function mountPatientMatch(entity: PatientMatch = createPatientMatch(), index = 0) {
    return mountModuleComponent(RQueryPatientMatch, {
        entity,
        queryId: 'q-1',
        index,
    });
}

function statusBadge(wrapper: VueWrapper<any>, display: string) {
    return wrapper.findAll('span.rounded-full').find((el) => el.text() === display);
}

describe('RQueryPatientMatch', () => {
    it('should use the compact button size for an available similarity entry', async () => {
        const { wrapper } = mountModuleComponent(RQueryPatientMatch, { entity: createPatientMatch(), queryId: 'q-1' }, { 'GET /rd/similarity/config': () => config });

        await flushPromises();
        expect(wrapper.getComponent(DSimilarityEntryButton).getComponent(VCButton).props('size')).toBe('xs');
        wrapper.unmount();
    });
    it('should number the match by its one-based position in the collection', () => {
        const { wrapper } = mountPatientMatch(createPatientMatch(), 2);

        expect(wrapper.find('span.size-9').text()).toBe('3');
    });

    it('should fall back to the patient id without a usable position', () => {
        const { wrapper } = mountPatientMatch(createPatientMatch(), NaN);

        expect(wrapper.find('span.size-9').text()).toBe('p-1');
    });

    it('should render the patient facts', () => {
        const { wrapper } = mountPatientMatch();

        expect(wrapper.text()).toContain('42');
        expect(wrapper.text()).toContain('Männlich');
        expect(wrapper.text()).toContain('Lebend');
    });

    it('should omit the site fact for a match without a managing site', () => {
        const { wrapper } = mountPatientMatch();

        expect(wrapper.text()).not.toContain('Standort');
    });

    it('should render the managing site of the match', () => {
        const { wrapper } = mountPatientMatch(createPatientMatch({ managingSite: { code: 'site-a', display: 'Standort A' } }));

        expect(wrapper.text()).toContain('Standort A');
    });

    it('should tint the vital status of a living patient in the success color', () => {
        const { wrapper } = mountPatientMatch();

        expect(statusBadge(wrapper, 'Lebend')?.classes()).toContain('text-success-600');
    });

    it('should tint the vital status of a deceased patient in the error color', () => {
        const { wrapper } = mountPatientMatch(createPatientMatch({ vitalStatus: { code: 'deceased', display: 'Verstorben' } }));

        expect(statusBadge(wrapper, 'Verstorben')?.classes()).toContain('text-error-600');
    });

    it('should expand the matching criteria by default', () => {
        const { wrapper } = mountPatientMatch();

        expect(wrapper.text()).toContain('ORPHA:98896');
        expect(wrapper.text()).toContain('HP:0001250');
        expect(wrapper.find('[aria-label="Kriterien ein-/ausklappen"]').attributes('aria-expanded')).toBe('true');
    });

    it('should collapse the matching criteria on toggle', async () => {
        const { wrapper } = mountPatientMatch();

        const toggle = wrapper.find('[aria-label="Kriterien ein-/ausklappen"]');

        await toggle.trigger('click');

        expect(wrapper.text()).not.toContain('ORPHA:98896');
        expect(toggle.attributes('aria-expanded')).toBe('false');
    });

    it('should render every variant criterion as a property/value pair', () => {
        const { wrapper } = mountPatientMatch(createPatientMatch({ matchingCriteria: { variants: [{ gene: { code: 'BRCA1' }, zygosity: { code: 'hom' } }] } }));

        const text = wrapper.text().replace(/\s+/g, ' ');

        expect(text).toContain('Varianten');
        expect(text).toContain('gene:');
        expect(text).toContain('zygosity:');
    });

    it('should link to the patient detail page of the query', () => {
        const { wrapper } = mountPatientMatch();

        expect(wrapper.find('[title="Patient öffnen"]').attributes('to')).toBe('/rd/query/q-1/patients/p-1');
    });

    it.each([
        {
            site: 'site-a',
            status: 200,
            visible: true,
        },
        {
            site: undefined,
            status: 200,
            visible: true,
        },
        {
            site: 'site-b',
            status: 200,
            visible: false,
        },
        {
            site: 'site-a',
            status: 404,
            visible: false,
        },
        {
            site: 'site-a',
            status: 403,
            visible: false,
        },
    ])('should set entry visibility to $visible for site $site and config $status', async ({
        site,
        status,
        visible,
    }) => {
        const matchProps = {
            queryId: 'q-1',
            index: 0,
            entity: {
                id: 'RD-Q1',
                age: { value: 4, unit: 'Years' },
                gender: { code: 'female', display: 'Weiblich' },
                vitalStatus: { code: 'alive', display: 'Lebend' },
                managingSite: site ? { code: site } : undefined,
            },
        };
        const component = RQueryPatientMatch;
        const { wrapper } = mountModuleComponent(component, matchProps, {
            'GET /rd/queries/:id/patient-record/:patientId': () => ({ patient: matchProps.entity }),
            'GET /rd/similarity/config': () => (status === 200 ? config : fakeResponse(status, {})),
            'GET /rd/sites': () => ({ local: { code: 'site-a' }, others: [] }),
        });

        await flushPromises();
        expect(wrapper.text().includes('Ähnliche Patienten')).toBe(visible);

        if (visible) {
            const link = wrapper.findAll('a[href]').find((node) => node.text() === 'Ähnliche Patienten');

            expect(link?.exists()).toBe(true);
            expect(link!.attributes('href')).toBe(`/rd/similarity/RD-Q1?from=${encodeURIComponent('/rd/query/q-1/patients/RD-Q1')}`);
        }

        wrapper.unmount();
    });
});
