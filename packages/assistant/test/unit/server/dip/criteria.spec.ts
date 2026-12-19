// @vitest-environment node
import { describe, expect, it } from 'vitest';
import diagnosis from '../../../fixtures/mtb/query-a-diagnosis-C34.json';
import snv from '../../../fixtures/mtb/query-c-KRAS-p.G12C-one-letter.json';
import medication from '../../../fixtures/mtb/query-d-medication-sotorasib.json';
import cnv from '../../../fixtures/mtb/query-e-CNV-ERBB2-high-level-gain.json';
import fusion from '../../../fixtures/mtb/query-f-fusion-EML4-ALK.json';
import rdDiagnosis from '../../../fixtures/rd/d-diagnosis-marfan.json';
import rdGene from '../../../fixtures/rd/c-hpo-and-gene.json';
import { normaliseProteinChange, populationStatement, translateCriteria } from '../../../../src/runtime/server/dip/criteria';

describe('criteria translation', () => {
    it('translates MTB diagnosis and SNV criteria to the recorded bodies', () => {
        expect(translateCriteria('mtb', { diagnoses: ['C34'] })).toEqual(diagnosis.request.body.criteria);
        expect(translateCriteria('mtb', {
            genes: {
                operator: 'or',
                items: [{
                    gene: 'HGNC:6407', 
                    type: 'SNV', 
                    proteinChange: 'p.G12C', 
                }], 
            }, 
        })).toEqual({
            geneAlterations: {
                ...snv.request.body.criteria.geneAlterations,
                operator: 'or',
                items: [{
                    ...snv.request.body.criteria.geneAlterations.items[0],
                    gene: { code: 'HGNC:6407', system: 'https://www.genenames.org/' },
                }],
            },
        });
    });

    it('translates MTB medication, CNV, and fusion criteria', () => {
        expect(translateCriteria('mtb', {
            drugs: {
                operator: 'or', 
                items: ['L01XX73'], 
                usage: ['recommended'], 
            }, 
        })).toEqual({ medication: { ...medication.request.body.criteria.medication, operator: 'or' } });
        expect(translateCriteria('mtb', {
            genes: {
                operator: 'or',
                items: [{
                    gene: 'HGNC:3430', 
                    type: 'CNV', 
                    copyNumber: ['high-level-gain'], 
                }], 
            }, 
        })).toEqual({ geneAlterations: { ...cnv.request.body.criteria.geneAlterations, operator: 'or' } });
        expect(translateCriteria('mtb', {
            genes: {
                operator: 'or',
                items: [{
                    gene: 'HGNC:1316', 
                    type: 'Fusion', 
                    partner: 'HGNC:427', 
                }], 
            }, 
        })).toEqual({ geneAlterations: { ...fusion.request.body.criteria.geneAlterations, operator: 'or' } });
    });

    it('translates RD diagnosis, HPO, and variant criteria to the recorded bodies', () => {
        expect(translateCriteria('rd', { diagnoses: [{ system: 'orpha', code: 'ORPHA:558' }] })).toEqual(rdDiagnosis.submit.request.body.criteria);
        expect(translateCriteria('rd', {
            hpo: ['HP:0001166'],
            variants: [{ gene: 'HGNC:3603' }],
        })).toEqual(rdGene.submit.request.body.criteria);
    });
});

describe('protein change normalisation', () => {
    it('rewrites natural HGVS input to the three-letter form DIP finds by substring', () => {
        expect(normaliseProteinChange('p.G12C')).toBe('Gly12Cys');
        expect(normaliseProteinChange('p.g12c')).toBe('Gly12Cys');
        expect(normaliseProteinChange('p.(G12C)')).toBe('Gly12Cys');
        expect(normaliseProteinChange('p.C587Y')).toBe('Cys587Tyr');
        expect(normaliseProteinChange('NP_000129.3:p.(Cys587Tyr)')).toBe('Cys587Tyr');
        expect(normaliseProteinChange('p.E746_A750del')).toBe('Glu746_Ala750del');
        expect(normaliseProteinChange('p.R97Gfs*23')).toBe('Arg97GlyfsTer23');
        expect(normaliseProteinChange('p.Q61*')).toBe('Gln61Ter');
        expect(normaliseProteinChange('p.E3*')).toBe('Glu3Ter');
        expect(normaliseProteinChange('p.Thr1556AsnfsTer3')).toBe('Thr1556AsnfsTer3');
        expect(normaliseProteinChange('p.G12')).toBe('Gly12');
    });

    it('rejects text that is not a protein change', () => {
        expect(normaliseProteinChange('p.R213X')).toBeUndefined();
        expect(normaliseProteinChange('Marfan')).toBeUndefined();
        expect(normaliseProteinChange('p.=')).toBeUndefined();
        expect(normaliseProteinChange('p.0')).toBeUndefined();
        expect(normaliseProteinChange('p.12')).toBeUndefined();
        expect(normaliseProteinChange('p.(12_14del)')).toBeUndefined();
    });
});

describe('population statement', () => {
    const kras = { code: 'HGNC:6407', display: 'KRAS' };
    const nras = { code: 'HGNC:7989', display: 'NRAS' };

    it('keeps the gene operator, drug usage and the supporting flag', () => {
        const or = populationStatement('mtb', {
            diagnoses: [{ code: 'C34', display: 'Lunge' }],
            genes: {
                operator: 'or',
                items: [{
                    gene: kras, 
                    type: 'SNV', 
                    proteinChange: 'Gly12Cys', 
                }, {
                    gene: nras, 
                    type: 'SNV', 
                    supporting: true, 
                }], 
            },
            drugs: {
                operator: 'or', 
                items: [{ code: 'L01XX73', display: 'Sotorasib' }], 
                usage: ['recommended'], 
            },
        }, 7, 100);

        expect(or).toBe('Diagnose C34 (inkl. Unterkodes) UND (SNV in KRAS Gly12Cys ODER SNV in NRAS (als stützende Variante einer Therapieempfehlung)) UND Medikation Sotorasib (empfohlen): 7 von 100 Patienten');
        expect(populationStatement('mtb', { genes: { operator: 'and', items: [{ gene: kras }, { gene: nras }] } }, 3, 100))
            .toBe('(Genveränderung in KRAS UND Genveränderung in NRAS): 3 von 100 Patienten');
        expect(populationStatement('mtb', {
            drugs: {
                operator: 'and', 
                items: [{ code: 'A', display: 'A' }, { code: 'B', display: 'B' }], 
                usage: ['recommended', 'used'], 
            }, 
        }, 1, 100))
            .toBe('Medikation A UND B (empfohlen und verabreicht): 1 von 100 Patienten');
    });

    it('joins RD variants with ODER and qualifies expanding diagnosis systems', () => {
        expect(populationStatement('rd', {
            diagnoses: [{
                system: 'orpha', 
                code: 'ORPHA:558', 
                display: 'Marfan-Syndrom', 
            }, {
                system: 'alphaid', 
                code: 'I19094', 
                display: 'Marfan-Syndrom', 
            }],
            hpo: [{ code: 'HP:0001166', display: 'Arachnodactyly' }],
            variants: [{ gene: { code: 'HGNC:3603', display: 'FBN1' } }, { gene: { code: 'HGNC:11773', display: 'TGFBR2' } }],
        }, 5, 8435)).toBe([
            'Diagnose ORPHA:558 (inkl. Unterbegriffe und zugeordneter ICD-10-GM-Kodes) ODER I19094',
            'UND HPO-Merkmal HP:0001166 UND (Variante FBN1 ODER Variante TGFBR2): 5 von 8.435 Fälle',
        ].join(' '));
        expect(populationStatement('rd', {
            diagnoses: [{
                system: 'icd10gm', 
                code: 'Q87.4', 
                display: 'Marfan-Syndrom', 
            }], 
        }, 304, 8435))
            .toBe('Diagnose Q87.4 (inkl. Unterkodes und zugeordneter Orphanet-Begriffe): 304 von 8.435 Fälle');
    });

    it('says that spelling can cause a zero only for zero matches with variant text', () => {
        const hint = 'dass es keine Treffer gibt, kann auch an einer abweichenden Schreibweise der Variante liegen';

        expect(populationStatement('rd', { variants: [{ gene: { code: 'HGNC:3603', display: 'FBN1' }, proteinChange: 'Cys587Tyr' }] }, 0, 8435)).toContain(hint);
        expect(populationStatement('mtb', {
            genes: {
                operator: 'or',
                items: [{
                    gene: kras, 
                    type: 'SNV', 
                    dnaChange: 'c.34G>T', 
                }], 
            }, 
        }, 0, 100)).toContain(hint);
        expect(populationStatement('rd', { variants: [{ gene: { code: 'HGNC:3603', display: 'FBN1' }, proteinChange: 'Cys587Tyr' }] }, 1, 8435)).not.toContain(hint);
        expect(populationStatement('rd', { variants: [{ gene: { code: 'HGNC:3603', display: 'FBN1' } }] }, 0, 8435)).not.toContain(hint);
    });
});
