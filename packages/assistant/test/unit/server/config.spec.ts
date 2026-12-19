// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkAssistantConfig, checkCareModeConfig, resolveAssistantConfig } from '../../../src/runtime/server/config';

const base = {
    apiUrl: 'http://backend:9000',
    public: { assistantEnabled: true, authupUrl: 'http://authup:3010/' },
};

describe('resolveAssistantConfig', () => {
    it('defaults to the local profile and codex-cli with its model', () => {
        const config = resolveAssistantConfig(base);

        expect(config.profile).toBe('local');
        expect(config.provider).toBe('codex-cli');
        expect(config.model).toBe('gpt-6.3-astra');
        expect(config.apiUrl).toBe('http://backend:9000/');
        expect(config.maxSteps).toBe(8);
    });

    it('is disabled unless the public flag is exactly true', () => {
        expect(resolveAssistantConfig({ ...base, public: { assistantEnabled: 'true' } }).enabled).toBe(false);
    });
});

describe('checkAssistantConfig', () => {
    it('refuses codex-cli in the local profile', () => {
        const problems = checkAssistantConfig(resolveAssistantConfig(base));

        expect(problems.join(' ')).toContain('codex-cli');
    });

    it('accepts openai against an allowed host in the local profile', () => {
        const config = resolveAssistantConfig({
            ...base,
            assistant: {
                provider: 'openai',
                endpoint: 'https://models.example.org/v1',
                allowedHosts: 'Models.example.org',
            },
        });

        expect(checkAssistantConfig(config)).toEqual([]);
        expect(config.endpoint).toBe('https://models.example.org/v1/');
    });

    it('allows care mode in the demo profile only with the explicit switch for synthetic data, and keeps research open', () => {
        const demo = (assistant: Record<string, unknown>) => resolveAssistantConfig({
            ...base,
            assistant: {
                provider: 'codex-cli', 
                profile: 'demo', 
                ...assistant, 
            },
            public: { ...base.public, assistantCareMode: true },
        });

        expect(checkCareModeConfig(demo({})).join(' ')).toContain('NUXT_ASSISTANT_CARE_MODE_DEMO');
        expect(checkCareModeConfig(demo({ careModeDemo: 'true' }))).toHaveLength(1);
        expect(checkCareModeConfig(demo({ careModeDemo: true }))).toEqual([]);
        expect(checkAssistantConfig(demo({}))).toEqual([]);
    });

    it('keeps the local profile rules for care mode', () => {
        const local = (assistant: Record<string, unknown>) => resolveAssistantConfig({
            ...base,
            assistant,
            public: { ...base.public, assistantCareMode: true },
        });

        expect(checkAssistantConfig(local({ provider: 'codex-cli', careModeDemo: true })).join(' ')).toContain('codex-cli');

        const openai = local({
            provider: 'openai',
            endpoint: 'https://models.example.org/v1/',
            allowedHosts: 'models.example.org',
        });

        expect(checkAssistantConfig(openai)).toEqual([]);
        expect(checkCareModeConfig(openai)).toEqual([]);
    });

    it('refuses a model host that is not allowed', () => {
        const config = resolveAssistantConfig({
            ...base,
            assistant: {
                provider: 'openai',
                profile: 'demo',
                endpoint: 'https://elsewhere.example.com/v1/',
                allowedHosts: 'models.example.org',
            },
        });

        expect(checkAssistantConfig(config).join(' ')).toContain('elsewhere.example.com');
    });
});
