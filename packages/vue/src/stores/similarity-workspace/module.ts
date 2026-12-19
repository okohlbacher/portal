import type {
    CompactRow,
    EffectiveProfile,
    FeatureState,
    ISimilarityAPI,
    ISiteAPI,
    IndexPatientView,
    SearchResult,
    SimilarityConfig,
    UseCase,
} from '@dnpm-dip/http-kit';
import { similaritySchemas } from '@dnpm-dip/http-kit';
import {
    buildExplanationRequest,
    buildSearchRequest,
    effectiveProfile,
    rerank,
    contract as similarityContract,
    jsonEqual as similarityJsonEqual,
} from '@dnpm-dip/kit';
import {
    computed,
    ref,
    shallowRef,
    toRaw,
} from 'vue';
import type { Comparison } from './types';
import type { SimilarityRegistry } from '../../components/core/similarity/types';

function statusCode(error : unknown) : number | undefined {
    const e = error as {
        status? : number,
        statusCode? : number,
        response? : { status? : number }
    };

    return e?.response?.status ?? e?.statusCode ?? e?.status;
}

// Gateway ErrorHandler and SimilarityController prefix server Outcome details; strip recognized status prefixes for display.
function errorText(error : unknown, operation = 'Suche') : string {
    const issues = (error as { response? : { data? : { issues? : Array<{ details? : string }> } } })?.response?.data?.issues;

    if (Array.isArray(issues)) {
        const prefixes : Record<number, string> = {
            400: 'Bad request: ',
            403: 'Forbidden: ',
            404: 'Not found: ',
            409: 'Conflict: ',
            500: 'Server error: ',
            503: 'Service unavailable: ',
        };
        const prefix = prefixes[statusCode(error) ?? 0];
        const details = issues.map((issue) => {
            const text = issue.details;

            return prefix && text?.startsWith(prefix) ? text.slice(prefix.length) : text;
        }).filter(Boolean);

        if (details.length) {
            return details.join(' ');
        }
    }

    if (Error.isError(error) && ['Inkompatibler Vertrag', 'Unpassende Metrik'].includes(error.message)) {
        return 'Portal und Server passen nicht zusammen. Bitte den Support informieren.';
    }

    if (operation === 'Suche') {
        return 'Die Suche konnte nicht ausgeführt werden.';
    }

    if (operation === 'Laden des Vergleichs') {
        return 'Der Vergleich konnte nicht geladen werden.';
    }

    return 'Die Daten konnten nicht geladen werden.';
}

/** Creates similarity workspace state and actions with the supplied extension registry. */
export function createSimilarityWorkspaceStore(options : { registry : SimilarityRegistry }) {
    // ---- State

    const config = shallowRef<SimilarityConfig | null>(null);
    const view = shallowRef<IndexPatientView | null>(null);
    const profile = ref<EffectiveProfile | null>(null);
    const applied = shallowRef<EffectiveProfile | null>(null);
    const ranked = shallowRef<EffectiveProfile | null>(null);
    const comparison = shallowRef<Comparison | null>(null);
    // Opening or closing a comparison invalidates earlier dialog responses independently of the search.
    let comparisonToken = 0;
    const result = shallowRef<SearchResult | null>(null);
    const status = ref<'idle' | 'loading' | 'current' | 'draft' | 'preview' | 'requerying' | 'error'>('idle');
    const requeryReason = ref('');
    const message = ref('');
    const errorTitle = ref('');
    /** HTTP status of the last failure, e.g. 404 when the index patient does not exist. */
    const errorStatus = ref<number | null>(null);
    let feedbackTimer : ReturnType<typeof setTimeout> | undefined;
    function feedback(text : string) {
        clearTimeout(feedbackTimer);
        requeryReason.value = text;

        if (text) {
            feedbackTimer = setTimeout(() => {
                requeryReason.value = '';
            }, 6000);
        }
    }
    const minLabel = computed(() => profile.value?.minLabel ?? '');
    const limit = computed(() => profile.value?.limit ?? 0);
    const descriptor = computed(() => config.value?.metrics.find((m) => m.id === profile.value?.metric) ?? null);
    const availability = ref<Record<string, 'yes' | 'no' | 'error'>>({});
    const configs = new Map<UseCase, SimilarityConfig | null>();
    const probes = new Map<UseCase, { token? : number, promise : Promise<SimilarityConfig | null> }>();
    const sites = ref<Record<string, string>>({});
    const siteProbes = new Map<UseCase, Promise<void>>();
    const selected = new Map<UseCase, string>();
    let api : ISimilarityAPI | undefined;
    let useCase : UseCase;
    let patientId = '';
    // Search-affecting actions advance generation; only responses with the current token may update the workspace.
    let generation = 0;
    // reset() advances session so probes completing after logout cannot refill the caches.
    let session = 0;

    // ---- Availability

    async function probeConfig(
        client : ISimilarityAPI,
        uc : UseCase,
        token? : number,
    ) : Promise<SimilarityConfig | null> {
        if (configs.has(uc) && !(typeof token === 'number' && availability.value[uc] === 'error')) {
            return configs.get(uc)!;
        }

        const existing = probes.get(uc);

        if (existing && (existing.token === undefined || existing.token === token)) {
            return existing.promise;
        }

        const epoch = session;
        const current = () => epoch === session && (token === undefined || token === generation);
        const probe = (async () => {
            try {
                const body = await (typeof token === 'number' ? retry(() => client.getConfig(), () => token === generation) : client.getConfig());
                let parsed : SimilarityConfig;

                try {
                    parsed = similaritySchemas.config.parse(body);

                    if (parsed.contract !== similarityContract) {
                        throw new Error('Incompatible contract');
                    }
                } catch {
                    if (current()) {
                        configs.set(uc, null);
                        availability.value[uc] = 'no';
                    }

                    return null;
                }

                if (current()) {
                    configs.set(uc, parsed);
                    availability.value[uc] = 'yes';
                }

                return parsed;
            } catch (error) {
                if (current() && statusCode(error) !== 401) {
                    configs.set(uc, null);
                    availability.value[uc] = [403, 404].includes(statusCode(error)!) ? 'no' : 'error';
                }

                return null;
            } finally {
                if (epoch === session && probes.get(uc)?.token === token) {
                    probes.delete(uc);
                }
            }
        })();

        probes.set(uc, { token, promise: probe });

        return probe;
    }
    /** Probes and caches similarity availability for the use case. */
    async function ensureConfig(client : ISimilarityAPI, inputUseCase : UseCase | Lowercase<UseCase>) {
        return probeConfig(client, inputUseCase.toUpperCase() as UseCase);
    }
    /** Resolves and caches the local site for entry visibility checks. */
    async function ensureLocalSite(client : ISiteAPI, inputUseCase : UseCase | Lowercase<UseCase>) {
        const uc = inputUseCase.toUpperCase() as UseCase;

        if (sites.value[uc]) {
            return undefined;
        }

        if (siteProbes.has(uc)) {
            return siteProbes.get(uc);
        }

        const epoch = session;
        const probe = Promise.resolve().then(() => client.getItems(uc.toLowerCase())).then((response) => {
            if (epoch === session) {
                sites.value[uc] = response.local.code;
            }
        }).catch(() => undefined).finally(() => {
            if (epoch === session) {
                siteProbes.delete(uc);
            }
        });

        siteProbes.set(uc, probe);

        return probe;
    }
    /** Shows configured use cases for locally managed patients, accepting an omitted managing site. */
    function isEntryVisible(inputUseCase : UseCase | Lowercase<UseCase>, managingSite? : string | { code : string } | null) {
        const uc = inputUseCase.toUpperCase() as UseCase;
        const site = typeof managingSite === 'string' ? managingSite : managingSite?.code;

        return availability.value[uc] === 'yes' && (!site || site === sites.value[uc]);
    }
    // ---- Requests

    // Retry only 503, at most five times one second apart, while the requesting search or comparison remains current.
    async function retry<T>(operation : () => Promise<T>, isCurrent : () => boolean) : Promise<T> {
        for (let attempt = 0; ; attempt++) {
            try {
                return await operation();
            } catch (error) {
                if (statusCode(error) !== 503 || attempt >= 5 || !isCurrent()) {
                    throw error;
                }

                await new Promise((resolve) => {
                    setTimeout(resolve, 1000);
                });

                if (!isCurrent()) {
                    throw error;
                }
            }
        }
    }
    function constraints() {
        if (!descriptor.value || !config.value || !profile.value) {
            return [];
        }

        return [...descriptor.value.constraints, ...config.value.filterConstraints]
            .filter((c) => c.kind === 'AT_LEAST_ONE_TRUE' && c.parameters.every((id) => !(profile.value!.parameters[id] === true)))
            .map((c) => c.text);
    }
    function fail(error : unknown, operation = 'Suche') {
        errorTitle.value = statusCode(error) ? `HTTP ${statusCode(error)}` : '';
        errorStatus.value = statusCode(error) ?? null;
        status.value = 'error';
        message.value = errorText(error, operation);
    }
    async function search(afterPresetChange = false, token = ++generation) {
        if (!api || !descriptor.value || !profile.value || !view.value || !config.value) {
            return;
        }

        const errors = constraints();

        if (errors.length) {
            message.value = errors.join(' ');
            status.value = 'draft';

            return;
        }

        message.value = '';
        feedback('');

        const previousCounts = result.value?.counts.byLabel;

        const request = buildSearchRequest({
            useCase,
            indexPatientId: patientId,
            descriptor: descriptor.value,
            profile: profile.value,
            filters: config.value.filters,
            queryFeatures: view.value.queryFeatures,
            afterPresetChange,
        });
        const client = api;

        status.value = result.value ? 'requerying' : 'loading';

        try {
            const response = await retry(() => client.search(request), () => token === generation);

            if (token !== generation) {
                return;
            }

            const parsed = similaritySchemas.searchResult.parse(response);

            if (parsed.contract !== similarityContract) {
                throw new Error('Inkompatibler Vertrag');
            }

            result.value = parsed;
            // Adopt result.request after every response: preset defaults and the canonical profile depend on the patient.
            applied.value = parsed.request;
            ranked.value = parsed.request;
            profile.value = structuredClone(parsed.request);
            status.value = 'current';

            if (previousCounts) {
                const changes = descriptor.value.labels
                    .filter((l) => l.rank > 0 && previousCounts[l.id] !== parsed.counts.byLabel?.[l.id])
                    .map((l) => ` – ${l.text} ${(previousCounts[l.id] ?? 0).toLocaleString('de-DE')} → ${(parsed.counts.byLabel?.[l.id] ?? 0).toLocaleString('de-DE')}`)
                    .join('');

                feedback(`Ergebnis aktualisiert${changes}`);
            }
        } catch (error) {
            if (token === generation) {
                fail(error);
            }
        }
    }
    // ---- Workspace loading

    async function loadMetric(id : string, token : number, retainedLimit? : number, requestedPreset? : string) {
        closeComparison();

        if (!api || !config.value) {
            return;
        }

        status.value = 'loading';
        result.value = null;
        applied.value = null;
        ranked.value = null;

        try {
            const client = api;
            const response = await retry(() => client.getIndexPatient(patientId, id), () => token === generation);

            if (token !== generation) {
                return;
            }

            const parsed = similaritySchemas.indexPatientView.parse(response);

            if (parsed.contract !== similarityContract) {
                throw new Error('Inkompatibler Vertrag');
            }

            view.value = parsed;

            const d = config.value.metrics.find((m) => m.id === id)!;

            const limit = retainedLimit ?? config.value.limits.defaultLimit;
            const presetId = requestedPreset ?
                d.presets.find((p) => p.id.toLowerCase() === requestedPreset.toLowerCase())?.id :
                undefined;

            profile.value = presetId && presetId !== parsed.defaultPreset ?
                effectiveProfile(
                    d,
                    presetId,
                    { limit, minLabel: parsed.request.minLabel },
                    parsed.presetFeatureStates,
                    config.value.filters,
                ) as EffectiveProfile :
                {
                    ...structuredClone(parsed.request),
                    preset: parsed.defaultPreset,
                    limit,
                };

            if (profile.value.metric !== d.id) {
                throw new Error('Unpassende Metrik');
            }

            selected.set(useCase, id);
            await search(true, token);
        } catch (error) {
            if (token === generation) {
                fail(error, 'Laden');
            }
        }
    }
    /** Loads configuration and the patient's selected metric, then performs the initial search. */
    async function load(
        client : ISimilarityAPI,
        inputUseCase : UseCase | Lowercase<UseCase>,
        id : string,
        options : { preset? : string } = {},
    ) {
        closeComparison();
        feedback('');

        const uc = inputUseCase.toUpperCase() as UseCase;
        const token = ++generation;

        ranked.value = null;
        applied.value = null;

        api = client;
        useCase = uc;
        patientId = id;
        status.value = 'loading';
        view.value = null;
        profile.value = null;
        result.value = null;
        message.value = '';

        const cfg = await probeConfig(client, uc, token);

        if (token !== generation) {
            return;
        }

        config.value = cfg;

        if (!cfg) {
            status.value = 'error';
            message.value = availability.value[uc] === 'no' ? 'Die Suche nach ähnlichen Patienten ist an diesem Standort nicht freigeschaltet.' : 'Die Suche nach ähnlichen Patienten ist gerade nicht erreichbar.';

            return;
        }

        const metric = selected.get(uc);

        const offered = cfg.metrics.some((m) => m.id === metric);

        await loadMetric(offered ? metric! : cfg.defaultMetric, token, undefined, options.preset);
    }
    // ---- Profile actions

    /** Selects a metric and reloads patient defaults while retaining the result limit. */
    async function setMetric(id : string) {
        const exists = config.value?.metrics.some((m) => m.id === id);

        if (!exists) {
            return;
        }

        await loadMetric(id, ++generation, profile.value?.limit);
    }
    /** Selects a preset and searches with fresh patient-dependent defaults. */
    async function setPreset(id : string) {
        feedback('');

        const exists = descriptor.value?.presets.some((p) => p.id === id);

        if (!exists || !descriptor.value || !view.value || !profile.value || !config.value) {
            return;
        }

        const replaced = Object.values(profile.value.featureStates).some((state) => state === 'MUST' || state === 'IGNORE');

        profile.value = effectiveProfile(
            descriptor.value,
            id,
            { limit: profile.value.limit, minLabel: profile.value.minLabel },
            view.value.presetFeatureStates,
            config.value.filters,
        ) as EffectiveProfile;
        await search(true);

        if (replaced && status.value === 'current') {
            message.value = `Ihre Festlegungen zu Merkmalen wurden durch die Vorgabe „${descriptor.value.presets.find((p) => p.id === id)?.label}“ ersetzt.`;
        }
    }
    /** Updates a visible parameter, reranking locally only when the pool proves sufficient. */
    async function setParameter(id : string, value : unknown) {
        const spec = [...(descriptor.value?.parameters ?? []), ...(config.value?.filters ?? [])].find((p) => p.id === id);

        if (!spec || spec.visibility === 'HIDDEN' || !profile.value || !descriptor.value) {
            return;
        }

        feedback('');
        profile.value.parameters[id] = value;

        const token = ++generation;
        const errors = constraints();

        if (errors.length) {
            status.value = 'draft';
            message.value = errors.join(' ');

            return;
        }

        const nonWeightParameters = [...descriptor.value.parameters, ...(config.value?.filters ?? [])].filter((p) => p.kind !== 'WEIGHT_STEP');
        // Local reranking is allowed only when all non-weight settings still match the applied request.
        const onlyWeightsChanged = applied.value && profile.value.metric === applied.value.metric &&
            profile.value.preset === applied.value.preset && profile.value.minLabel === applied.value.minLabel &&
            profile.value.limit === applied.value.limit && similarityJsonEqual(profile.value.featureStates, applied.value.featureStates) &&
            nonWeightParameters.every((p) => similarityJsonEqual(profile.value!.parameters[p.id], applied.value!.parameters[p.id]));

        if (spec.kind === 'WEIGHT_STEP' && onlyWeightsChanged && applied.value && result.value) {
            const aggregator = options.registry.aggregators.get(descriptor.value.aggregation.kind);

            try {
                const needsRequery = aggregator.needsRequery(applied.value, profile.value, result.value, descriptor.value);

                if (!needsRequery && result.value.pool) {
                    result.value = { ...result.value, results: rerank(result.value.pool, profile.value, descriptor.value, aggregator) };
                    ranked.value = structuredClone(toRaw(profile.value));
                    status.value = 'current';
                    message.value = '';
                    feedback('Reihenfolge aktualisiert');

                    return;
                }
            } catch (error) {
                // rerank or aggregator weight validation can throw RangeError; fall through to a server query for validation.
                if (!(error instanceof RangeError)) {
                    throw error;
                }
            }
        }

        await search(false, token);
    }
    /** Updates a settable query feature within the metric's MUST limit and searches again. */
    async function setFeatureState(id : string, state : FeatureState) {
        feedback('');

        const settable = view.value?.queryFeatures.some((f) => f.id === id && f.settable);

        if (!profile.value || !descriptor.value || !settable) {
            return;
        }

        if (state !== 'ON' && !descriptor.value.featureStates.states.includes(state)) {
            return;
        }

        const next = { ...profile.value.featureStates };

        if (state === 'ON') {
            delete next[id];
        } else {
            next[id] = state;
        }

        const mustCount = Object.values(next).filter((s) => s === 'MUST').length;

        if (mustCount > descriptor.value.featureStates.maxMust) {
            message.value = `Höchstens ${descriptor.value.featureStates.maxMust} Merkmale können „muss übereinstimmen“ sein.`;

            return;
        }

        profile.value.featureStates = next;
        await search();
    }
    /** Sets a known minimum label and searches again. */
    async function setMinLabel(id : string) {
        const exists = descriptor.value?.labels.some((label) => label.id === id);

        if (!profile.value || !exists) {
            return;
        }

        profile.value.minLabel = id;
        await search();
    }
    /** Sets a positive result limit within the configured maximum and searches again. */
    async function setLimit(n : number) {
        if (!profile.value || !config.value || !Number.isSafeInteger(n) || n < 1 || n > config.value.limits.maxLimit) {
            return;
        }

        profile.value.limit = n;
        await search();
    }
    // ---- Comparison

    /** Closes the dialog and invalidates pending comparison responses. */
    function closeComparison() {
        comparison.value = null;
        comparisonToken++;
    }
    async function fetchComparison(captured : Comparison) {
        const token = ++comparisonToken;
        const client = api!;

        comparison.value = {
            ...captured,
            status: 'loading',
            explained: null,
            message: '',
        };

        const stale = 'Die Daten haben sich seit der Suche geändert. Bitte neu suchen.';

        try {
            if (!client || !captured.request || !captured.ranked) {
                throw new Error('Suchprofil nicht verfügbar');
            }

            const { request } = captured;
            const response = await retry(() => client.explain(request), () => token === comparisonToken);

            if (token !== comparisonToken) {
                return;
            }

            const parsed = similaritySchemas.explanationResult.parse(response);

            if (parsed.contract !== similarityContract) {
                throw new Error('Inkompatibler Vertrag');
            }

            const same = parsed.row.patientId === captured.row.patientId && parsed.row.rank === captured.row.rank &&
                parsed.row.label === captured.row.label && similarityJsonEqual(parsed.request, captured.ranked);

            comparison.value = {
                ...captured,
                status: same ? 'ready' : 'stale',
                explained: same ? parsed.row : null,
                message: same ? '' : stale,
            };
        } catch (error) {
            if (token === comparisonToken) {
                comparison.value = {
                    ...captured,
                    status: statusCode(error) === 404 ? 'stale' : 'error',
                    explained: null,
                    message: statusCode(error) === 404 ? stale : errorText(error, 'Laden des Vergleichs'),
                };
            }
        }
    }
    /** Captures the displayed candidate and ranking profile and loads its explanation. */
    async function openComparison(row : CompactRow) {
        const token = ++comparisonToken;
        const captured : Comparison = {
            row: structuredClone(toRaw(row)),
            request: null,
            ranked: ranked.value ? structuredClone(ranked.value) : null,
            status: 'loading',
            explained: null,
            message: '',
        };

        comparison.value = captured;

        try {
            if (!api || !descriptor.value || !applied.value || !ranked.value || !config.value || !result.value) {
                throw new Error('Suchprofil nicht verfügbar');
            }

            captured.request = buildExplanationRequest({
                useCase,
                indexPatientId: patientId,
                descriptor: descriptor.value,
                profile: applied.value,
                ranked: ranked.value,
                filters: config.value.filters,
                queryFeatures: result.value.queryFeatures,
                patientId: row.patientId,
            });

            await fetchComparison(captured);
        } catch (error) {
            if (token === comparisonToken) {
                comparison.value = {
                    ...captured,
                    status: 'error',
                    message: errorText(error, 'Laden des Vergleichs'),
                    errorTitle: statusCode(error) ? `HTTP ${statusCode(error)}` : '',
                };
            }
        }
    }
    /** Retries the comparison with its captured request rather than the current workspace profile. */
    async function retryComparison() {
        if (comparison.value) {
            if (comparison.value.request) {
                await fetchComparison(comparison.value);
            } else {
                await openComparison(comparison.value.row);
            }
        }
    }
    // ---- Lifecycle

    /** Clears patient results and invalidates pending requests while retaining availability caches. */
    function clearResult() {
        closeComparison();
        feedback('');
        ranked.value = null;
        generation++;
        api = undefined;
        config.value = null;
        view.value = null;
        profile.value = null;
        applied.value = null;
        result.value = null;
        status.value = 'idle';
        message.value = '';
        requeryReason.value = '';
        errorTitle.value = '';
        errorStatus.value = null;
        patientId = '';
    }
    /** Clears the workspace and all session-scoped availability, site and metric caches. */
    function reset() {
        clearResult();
        session++;
        configs.clear();
        probes.clear();
        selected.clear();
        siteProbes.clear();
        sites.value = {};
        availability.value = {};
    }

    function safe<Args extends unknown[]>(action : (...args : Args) => Promise<void>, operation = 'Suche') {
        return async (...args : Args) => {
            try {
                await action(...args);
            } catch (error) {
                fail(error, operation);
            }
        };
    }

    // ---- Public actions

    return {
        config,
        descriptor,
        view,
        profile,
        minLabel,
        limit,
        applied,
        ranked,
        comparison,
        openComparison,
        retryComparison,
        closeComparison,
        result,
        status,
        message,
        errorTitle,
        errorStatus,
        requeryReason,
        availability,
        ensureConfig,
        ensureLocalSite,
        isEntryVisible,
        load: safe(load, 'Laden'),
        setMetric: safe(setMetric, 'Laden'),
        setPreset: safe(setPreset),
        setParameter: safe(setParameter),
        setFeatureState: safe(setFeatureState),
        setMinLabel: safe(setMinLabel),
        setLimit: safe(setLimit),
        /** Searches again with the current profile. */
        apply: safe(() => search()),
        reset,
        clearResult,
    };
}
