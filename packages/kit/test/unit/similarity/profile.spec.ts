import { describe, expect, it } from 'vitest';
import { buildSearchRequest, effectiveProfile, jsonEqual } from '../../../src';
import type { SimilarityParameter } from '../../../src';
import { descriptor } from './helpers';

describe('effectiveProfile', () => {
    it('should omit unchanged string lists after normalising preset and default baselines', () => {
        for (const usePreset of [true, false]) {
            const descriptorWithList = descriptor(['x']);

            descriptorWithList.parameters.push({
                id: 'genes',
                kind: 'STRING_LIST',
                visibility: 'USER',
                modality: null,
                default: ['b', 'a', 'b'],
            });

            if (usePreset) {
                descriptorWithList.presets[0]!.values.genes = ['b', 'a', 'b'];
            }

            const profile = effectiveProfile(descriptorWithList, 'test-preset', { limit: 5 }, {}, []);
            const request = buildSearchRequest({
                descriptor: descriptorWithList,
                profile,
                useCase: 'MTB',
                indexPatientId: 'P',
                queryFeatures: [],
            });

            expect(profile.parameters.genes).toEqual(['a', 'b']);
            expect(request.parameters).toEqual({});
        }
    });

    const d = descriptor(['x']);

    d.parameters.push({
        id: 'list',
        kind: 'STRING_LIST',
        visibility: 'USER',
        modality: null,
        default: [],
    });
    d.presets[0]!.values = { 'weight.x': 2, enabled: true };

    const filters: SimilarityParameter[] = [{
        id: 'enabled',
        kind: 'BOOLEAN',
        visibility: 'USER',
        modality: null,
        default: false,
    }];

    it('should apply defaults, preset values, overrides, and patient-specific states without mutation', () => {
        const overrides = {
            limit: 37,
            parameters: {
                'weight.x': 0,
                enabled: false,
                list: ['\u{10000}', 'a', '\uE000', 'a'],
            },
        };
        const before = JSON.stringify(overrides);
        const result = effectiveProfile(d, 'test-preset', overrides, {
            'test-preset': {
                z: 'MUST',
                a: 'IGNORE',
                on: 'ON',
            },
        }, filters);

        expect(result.parameters).toEqual({
            'weight.x': 0,
            list: ['a', '\uE000', '\u{10000}'],
            enabled: false,
        });
        expect(result.featureStates).toEqual({ a: 'IGNORE', z: 'MUST' });
        expect(result.minLabel).toBe('LOW');
        expect(result.limit).toBe(37);
        expect(JSON.stringify(overrides)).toBe(before);
        expect(effectiveProfile(d, 'test-preset', { featureStates: {}, limit: 50 }, { 'test-preset': { a: 'MUST' } }, filters).featureStates).toEqual({});
        expect(effectiveProfile(d, 'test-preset', { limit: 50 }, {}, filters).parameters).toEqual({
            'weight.x': 2,
            list: [],
            enabled: true,
        });
        expect(() => effectiveProfile(d, 'missing', {}, {}, [])).toThrow();
    });
    it('should require the configured or applied limit', () => {
        expect(() => effectiveProfile(d, 'test-preset', {}, {}, filters)).toThrow(
            new RangeError('effectiveProfile: overrides.limit is required (config.limits.defaultLimit or the applied limit)'),
        );
    });
    it('should ignore hidden overrides and never send hidden values, even from a modified profile', () => {
        const hiddenDescriptor = descriptor(['x']);

        hiddenDescriptor.parameters[0]!.visibility = 'HIDDEN';
        hiddenDescriptor.presets[0]!.values = { 'weight.x': 2 };
        hiddenDescriptor.presets.push({
            id: 'other',
            sortMode: 'SCORE',
            values: {},
        });

        const hiddenFilters: SimilarityParameter[] = [{
            id: 'hiddenFilter',
            kind: 'BOOLEAN',
            visibility: 'HIDDEN',
            modality: null,
            default: false,
        }];
        const overrides = { parameters: { 'weight.x': 3, hiddenFilter: true }, limit: 17 };
        const presetProfile = effectiveProfile(hiddenDescriptor, 'test-preset', overrides, {}, hiddenFilters);
        const defaultProfile = effectiveProfile(hiddenDescriptor, 'other', overrides, {}, hiddenFilters);

        expect(presetProfile.parameters).toEqual({ 'weight.x': 2, hiddenFilter: false });
        expect(defaultProfile.parameters).toEqual({ 'weight.x': 1, hiddenFilter: false });

        for (const parameters of [presetProfile.parameters, overrides.parameters]) {
            expect(JSON.stringify(buildSearchRequest({
                useCase: 'RD',
                indexPatientId: 'Q',
                descriptor: hiddenDescriptor,
                profile: { ...presetProfile, parameters },
                filters: hiddenFilters,
                queryFeatures: [],
            }))).toBe('{"contract":"v0.3","useCase":"RD","indexPatientId":"Q","metric":"test","preset":"test-preset","parameters":{},"featureStates":{},"minLabel":"LOW","limit":17}');
        }
    });
    it('should write byte-exact preset and override forms with descriptor/filter order and canonical states', () => {
        const profile = effectiveProfile(d, 'test-preset', {
            limit: 50,
            parameters: { 'weight.x': 0, enabled: false },
            featureStates: {
                z: 'MUST',
                absent: 'MUST',
                on: 'ON',
                a: 'IGNORE',
            },
        }, {}, filters);
        const input = {
            useCase: 'RD' as const,
            indexPatientId: 'Q',
            descriptor: d,
            profile,
            filters,
            queryFeatures: [{ id: 'z' }, { id: 'on' }, { id: 'a' }],
        };

        expect(JSON.stringify(buildSearchRequest(input))).toBe('{"contract":"v0.3","useCase":"RD","indexPatientId":"Q","metric":"test","preset":"test-preset","parameters":{"weight.x":0,"enabled":false},"featureStates":{"a":"IGNORE","z":"MUST"},"minLabel":"LOW","limit":50}');
        expect(JSON.stringify(buildSearchRequest({ ...input, afterPresetChange: true }))).toBe('{"contract":"v0.3","useCase":"RD","indexPatientId":"Q","metric":"test","preset":"test-preset","parameters":{},"minLabel":"LOW","limit":50}');
        expect(Object.keys(buildSearchRequest(input).parameters)).toEqual(['weight.x', 'enabled']);
    });
    it('should compare JSON recursively without depending on member order', () => {
        expect(jsonEqual({ a: [1, { x: 2, y: 3 }], b: null }, { b: null, a: [1, { y: 3, x: 2 }] })).toBe(true);
        expect(jsonEqual([1, 2], [2, 1])).toBe(false);
        expect(jsonEqual({ a: null }, { b: null })).toBe(false);
        expect(jsonEqual(null, {})).toBe(false);
    });
});
