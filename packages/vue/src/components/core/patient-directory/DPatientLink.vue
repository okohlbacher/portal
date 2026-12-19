<script setup lang="ts">
import { VCButton } from '@vuecs/button';
import { VCAlert } from '@vuecs/elements';
import { VCIcon } from '@vuecs/icon';
import type { PatientDirectoryEntry } from '@dnpm-dip/http-kit';
import { isClientError } from 'hapic';
import {
    onBeforeUnmount,
    onMounted,
    ref,
    watch,
} from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { usePatientDirectoryStore, useQuerySessionStore } from '../../../stores';
import DPatientDirectoryDenied from './DPatientDirectoryDenied.vue';
import { isPatientShortCode } from './from';

const props = defineProps<{
    useCase: string,
    patientId: string,
    hasPermission: boolean
}>();
const emit = defineEmits<{ state: [state: 'loading' | 'miss' | 'error' | 'denied' | 'choice'] }>();
const store = usePatientDirectoryStore();
const tracker = useQuerySessionStore();
const router = useRouter();
const state = ref<'loading' | 'miss' | 'error' | 'denied' | 'choice'>('loading');
const candidates = ref<PatientDirectoryEntry[]>([]);

function recordPath(id: string) {
    const queryId = store.sessions[props.useCase]?.queryId;

    return `/${props.useCase}/query/${queryId}/patients/${encodeURIComponent(id)}?from=${encodeURIComponent(`/${props.useCase}/patients`)}`;
}
let mounted = false;
let generation = 0;

async function resolve() {
    const version = ++generation;

    if (!props.hasPermission) {
        state.value = 'denied';

        return;
    }

    const value = props.patientId.trim();

    if (!value || value.length > 256) {
        state.value = 'miss';

        return;
    }

    state.value = 'loading';

    try {
        const result = await store.lookupPatient(props.useCase, value, undefined, true);

        if (version !== generation) {
            return;
        }

        const match = result.entries.find((entry) => entry.id === value);
        const queryId = store.sessions[props.useCase]?.queryId;

        if (match && queryId) {
            await router.replace(recordPath(match.id));

            return;
        }

        // Secondary form of the link: /{uc}/patients/<short code>. A full pseudonym always wins.
        if (queryId && isPatientShortCode(value)) {
            const byCode = (await store.lookupPatient(props.useCase, value)).entries;

            if (version !== generation) {
                return;
            }

            if (byCode.length === 1) {
                await router.replace(recordPath(byCode[0]!.id));

                return;
            }

            if (byCode.length > 1) {
                candidates.value = byCode;
                state.value = 'choice';

                return;
            }
        }

        state.value = 'miss';
    } catch (error) {
        if (version === generation) {
            state.value = isClientError(error) && error.response?.status === 403 ? 'denied' : 'error';
        }
    }
}

onMounted(() => {
    mounted = true;
    void resolve();
});
watch(state, (value) => emit('state', value), { immediate: true });
watch(() => [props.patientId, props.useCase, props.hasPermission], () => {
    if (mounted) {
        void resolve();
    }
});
onBeforeUnmount(() => {
    generation++;

    if (tracker.session?.id === store.sessions[props.useCase]?.queryId) {
        tracker.unTrack();
    }
});
</script>
<template>
    <div class="min-w-0 text-sm text-fg">
        <DPatientDirectoryDenied
            v-if="!hasPermission || state === 'denied'"
            :use-case="useCase"
        />
        <div
            v-else-if="state === 'loading'"
            role="status"
            aria-busy="true"
        >
            <VCIcon
                name="fa6-solid:spinner"
                class="animate-spin"
                aria-hidden="true"
            />
            Patient wird gesucht …
        </div>
        <template v-else>
            <VCAlert
                v-if="state === 'error'"
                color="error"
                variant="soft"
                size="sm"
            >
                Der Patient konnte nicht geöffnet werden.
                <VCButton
                    size="sm"
                    color="neutral"
                    variant="outline"
                    @click="resolve"
                >
                    Erneut versuchen
                </VCButton>
            </VCAlert>
            <template v-else-if="state === 'choice'">
                <p role="status">
                    Die Kurzkennung ist mehrfach vergeben. Bitte den Patienten wählen:
                </p>
                <ul class="mt-2 flex flex-col gap-1">
                    <li
                        v-for="entry in candidates"
                        :key="entry.id"
                    >
                        <RouterLink
                            :to="recordPath(entry.id)"
                            class="break-all font-mono text-primary-600 underline"
                        >
                            {{ entry.id }}
                        </RouterLink>
                        <span
                            v-if="entry.mainDiagnosis"
                            class="ms-2 text-fg-muted"
                        >{{ entry.mainDiagnosis.display || entry.mainDiagnosis.code }}</span>
                    </li>
                </ul>
            </template>
            <p
                v-else
                role="status"
            >
                Kein Patient mit diesem Pseudonym oder dieser Kurzkennung im Suchmodul dieses Standorts.
            </p>
            <VCButton
                :as="RouterLink"
                :to="`/${useCase}/patients`"
                color="primary"
                size="sm"
                class="mt-3"
            >
                Zu den eigenen Fällen
            </VCButton>
        </template>
    </div>
</template>
