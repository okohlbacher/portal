<script setup lang="ts">
import { VCButton } from '@vuecs/button';
import { VCAlert } from '@vuecs/elements';
import { VCIcon } from '@vuecs/icon';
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

const props = defineProps<{
    useCase: string,
    patientId: string,
    hasPermission: boolean
}>();
const store = usePatientDirectoryStore();
const tracker = useQuerySessionStore();
const router = useRouter();
const state = ref<'loading' | 'miss' | 'error' | 'denied'>('loading');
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
            await router.replace(`/${props.useCase}/query/${queryId}/patients/${encodeURIComponent(match.id)}?from=${encodeURIComponent(`/${props.useCase}/patients`)}`);
        } else {
            state.value = 'miss';
        }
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
            <p
                v-else
                role="status"
            >
                Kein Patient mit diesem Pseudonym im Suchmodul dieses Standorts.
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
