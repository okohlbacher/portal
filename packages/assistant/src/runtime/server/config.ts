import type { AssistantProfile, IAssistantConfig, ProviderId } from './types';

const DEFAULT_MODEL: Record<ProviderId, string> = {
    'codex-cli': 'gpt-6.3-astra',
    'claude-cli': 'claude-opus-5-5',
    openai: 'openai/gpt-oss-120b',
    fake: 'fake',
};

function withSlash(url: string) {
    return url && !url.endsWith('/') ? `${url}/` : url;
}

/**
 * Builds the settings from Nuxt's runtime config (`useRuntimeConfig(event)`), whose values
 * nuxt.config.ts has already validated. Pure, so it can be tested without Nitro.
 */
export function resolveAssistantConfig(runtimeConfig: Record<string, any>): IAssistantConfig {
    const a = runtimeConfig.assistant ?? {};
    const pub = runtimeConfig.public ?? {};
    const provider: ProviderId = a.provider || 'codex-cli';
    const profile: AssistantProfile = a.profile === 'demo' ? 'demo' : 'local';

    return {
        enabled: pub.assistantEnabled === true,
        careMode: pub.assistantCareMode === true,
        careModeDemo: a.careModeDemo === true,
        profile,
        provider,
        model: a.model || DEFAULT_MODEL[provider],
        effort: a.effort || 'medium',
        endpoint: withSlash(a.endpoint || ''),
        apiKey: a.apiKey || '',
        allowedHosts: String(a.allowedHosts || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
        codexBin: a.codexBin || 'codex',
        codexHome: a.codexHome || '',
        claudeBin: a.claudeBin || 'claude',
        auditFile: a.auditFile || '',
        maxSteps: Number(a.maxSteps) || 8,
        stepTimeoutMs: Number(a.stepTimeoutMs) || 90_000,
        dipTimeoutMs: Number(a.dipTimeoutMs) || 30_000,
        rateLimitPerMinute: Number(a.rateLimitPerMinute) || 10,
        apiUrl: withSlash(runtimeConfig.apiUrl || pub.apiUrl || ''),
        authupUrl: withSlash(runtimeConfig.authupUrl || pub.authupUrl || ''),
    };
}

/**
 * Returns German reasons why this configuration must not serve requests; empty = usable.
 * The `local` profile is for real patient data: no CLI provider, and the model endpoint must be an allowed host.
 */
export function checkAssistantConfig(config: IAssistantConfig): string[] {
    const problems: string[] = [];

    if (!config.apiUrl) {
        problems.push('Keine DIP-API-Adresse konfiguriert.');
    }

    if (!config.authupUrl) {
        problems.push('Keine Authup-Adresse konfiguriert.');
    }

    if (config.provider === 'openai') {
        let host = '';

        try {
            host = new URL(config.endpoint).hostname.toLowerCase();
        } catch {
            problems.push('Die Modell-Adresse ist ungültig.');
        }

        if (host && config.allowedHosts.length > 0 && !config.allowedHosts.includes(host)) {
            problems.push(`Der Modell-Host ${host} ist nicht freigegeben.`);
        }

        if (config.profile === 'local' && config.allowedHosts.length === 0) {
            problems.push('Im Profil "local" muss NUXT_ASSISTANT_ALLOWED_HOSTS gesetzt sein.');
        }
    }

    if (config.profile === 'local' && config.provider !== 'openai') {
        problems.push(`Im Profil "local" ist nur der Anbieter "openai" erlaubt, nicht "${config.provider}".`);
    }

    return problems;
}

/**
 * Returns German reasons why this configuration must not serve care-mode requests; empty = usable.
 * Care mode sends single records to the model, so in the `demo` profile it needs `careModeDemo` (synthetic data only).
 * Research requests are not affected.
 */
export function checkCareModeConfig(config: IAssistantConfig): string[] {
    if (config.profile === 'demo' && !config.careModeDemo) {
        return ['Der Versorgungsmodus braucht das Profil "local"; im Profil "demo" nur mit synthetischen Daten und NUXT_ASSISTANT_CARE_MODE_DEMO=true.'];
    }

    return [];
}
