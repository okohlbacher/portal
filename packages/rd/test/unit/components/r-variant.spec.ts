import { describe, expect, it } from 'vitest';
import { h } from 'vue';
import RVariant from '../../../src/runtime/components/core/RVariant.vue';
import type { Variant } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';

const patient : Variant['patient'] = {
    id: 'p-1',
    gender: { code: 'male' },
    birthDate: '1980-01-01',
};

function createVariant(extra: Partial<Variant> = {}) : Variant {
    return {
        id: 'v-1',
        patient,
        genes: [{ code: 'BRCA1', display: 'BRCA1' }],
        ...extra,
    };
}

function mountVariant(entity: Variant) {
    const mounted = mountModuleComponent(RVariant, { entity });

    return {
        ...mounted,
        text: mounted.wrapper.text().replace(/\s+/g, ' '),
    };
}

describe('RVariant', () => {
    it('should render every gene display as a comma separated list', () => {
        const { text } = mountVariant(createVariant({
            genes: [
                { code: 'BRCA1', display: 'BRCA1' },
                { code: 'TP53', display: 'TP53' },
            ],
        }));

        expect(text).toContain('Gene BRCA1, TP53');
    });

    it('should render the hgvs change codes rather than their display', () => {
        const { text } = mountVariant(createVariant({
            cDNAChange: { code: 'c.5266dupC', display: 'cDNA' },
            gDNAChange: { code: 'g.41276045dupG', display: 'gDNA' },
            proteinChange: { code: 'p.Gln1756Profs', display: 'protein' },
        }));

        expect(text).toContain('c.5266dupC');
        expect(text).toContain('g.41276045dupG');
        expect(text).toContain('p.Gln1756Profs');
        expect(text).not.toContain('cDNA');
    });

    it('should render the coded classification fields by display', () => {
        const { text } = mountVariant(createVariant({
            acmgClass: { code: '5', display: 'Pathogenic' },
            zygosity: { code: 'hom', display: 'Homozygous' },
            segregationAnalysis: { code: 'de-novo', display: 'De novo' },
            modeOfInheritance: { code: 'AD', display: 'Autosomal dominant' },
            significance: { code: 'primary', display: 'Primary' },
        }));

        expect(text).toContain('ACMG-Klasse 5 – pathogen');
        expect(text).toContain('Zygotie homozygot');
        expect(text).toContain('Segregationsanalyse De novo');
        expect(text).toContain('Vererbungsmodus Autosomal dominant');
        expect(text).toContain('Signifikanz Variante im Kontext der Erkrankung');
    });

    it('should render every acmg criterion as a comma separated list', () => {
        const { text } = mountVariant(createVariant({
            acmgCriteria: [
                { code: 'PVS1', display: 'PVS1' },
                { code: 'PS2', display: 'PS2' },
            ],
        }));

        expect(text).toContain('ACMG-Kriterium PVS1, PS2');
    });

    it('should render every clinvar accession number', () => {
        const { text } = mountVariant(createVariant({ clinVarID: ['VCV000017661', 'VCV000017662'] }));

        expect(text).toContain('ClinVar Zugangsnummer VCV000017661, VCV000017662');
    });

    it('should render PubMed publications as linked PMIDs, from the external or the plain id', () => {
        const { wrapper, text } = mountVariant(createVariant({
            publications: [
                { id: 'pub-1', extId: { value: '12345678', system: 'https://pubmed.ncbi.nlm.nih.gov/' } },
                { id: '10756346', type: 'Publication' },
                { id: 'doc-7', type: 'Publication' },
            ],
        }));

        expect(text).toContain('Publikationen PMID 12345678 (neuer Tab), PMID 10756346 (neuer Tab), doc-7');
        expect(text).not.toContain('Publication');
        expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toEqual([
            'https://pubmed.ncbi.nlm.nih.gov/12345678/',
            'https://pubmed.ncbi.nlm.nih.gov/10756346/',
        ]);
    });

    it('should omit every optional section that is not given', () => {
        const { text } = mountVariant(createVariant());

        expect(text).toContain('Gen BRCA1');
        expect(text).not.toContain('ACMG-Klasse');
        expect(text).not.toContain('Zygotie');
        expect(text).not.toContain('Publikationen');
        expect(text).not.toContain('ClinVar');
    });

    it('should pass the entity into the default slot', () => {
        const { wrapper } = mountModuleComponent({ render: () => h(RVariant, { entity: createVariant() }, { default: ({ entity }: { entity: Variant }) => h('span', `slot:${entity.id}`) }) });

        expect(wrapper.text()).toContain('slot:v-1');
    });

    it('should re-render when the variant changes', async () => {
        const { wrapper } = mountModuleComponent(RVariant, { entity: createVariant() });

        await wrapper.setProps({ entity: createVariant({ genes: [{ code: 'TP53', display: 'TP53' }] }) });

        expect(wrapper.text().replace(/\s+/g, ' ')).toContain('Gen TP53');
    });

    it('should hide labels without a value and accept plain-string HGVS changes', () => {
        const { text } = mountVariant(createVariant({
            cDNAChange: 'c.1A>G' as never,
            gDNAChange: { code: '', display: '' } as never,
            zygosity: { code: '', display: '' } as never,
            acmgCriteria: [],
            publications: [],
        }));

        expect(text).toContain('kodierende DNA-Änderung c.1A>G');
        expect(text).not.toContain('genomische DNA-Änderung');
        expect(text).not.toContain('Zygotie');
        expect(text).not.toContain('ACMG-Kriterium');
        expect(text).not.toContain('Publikationen');
    });

    it('should translate common English displays and show PubMed ids as visible links', () => {
        const { text, wrapper } = mountVariant(createVariant({
            acmgClass: { code: '4', display: 'Likely pathogenic' },
            zygosity: { code: 'het', display: 'Heterozygous' },
            significance: { code: 'x', display: 'Uncertain significance' },
            publications: [{ extId: { value: '10756346', system: 'https://pubmed.ncbi.nlm.nih.gov/' } }] as never,
        }));
        const link = wrapper.get('a[href="https://pubmed.ncbi.nlm.nih.gov/10756346/"]');

        expect(text).toContain('ACMG-Klasse 4 – wahrscheinlich pathogen');
        expect(text).toContain('Zygotie heterozygot');
        expect(text).toContain('Signifikanz unklare Signifikanz (VUS)');
        expect(link.text()).toBe('PMID 10756346 (neuer Tab)');
        expect(link.get('.sr-only').text()).toBe('(neuer Tab)');
        expect(link.classes()).toContain('underline!');
        // The theme's link colours computed grey on the dark card (2.05:1); the body text colour passes.
        expect(link.classes()).toContain('text-fg!');
        expect(link.classes()).not.toContain('text-primary-600');
    });

    it('should show the backend\'s English RD values in German (ACMG 3, significance, zygosity, inheritance)', () => {
        const { text } = mountVariant(createVariant({
            acmgClass: { code: '3', display: 'Unclear' },
            zygosity: { code: 'comp-het', display: 'Compound heterozygous' },
            modeOfInheritance: { code: 'X-linked', display: 'X-linked' },
            significance: { code: 'candidate', display: 'Candidate variant' },
        }));

        expect(text).toContain('ACMG-Klasse 3 – unklare Signifikanz (VUS)');
        expect(text).toContain('Zygotie compound-heterozygot');
        expect(text).toContain('Vererbungsmodus X-chromosomal');
        expect(text).toContain('Signifikanz Kandidatenvariante');
        expect(text).not.toMatch(/Unclear|Candidate variant/);
    });
});
