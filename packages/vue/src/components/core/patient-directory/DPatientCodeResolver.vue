<script setup lang="ts">
import { VCButton } from '@vuecs/button';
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
import { isPatientShortCode } from './from';

/**
 * Guards a page addressed by patient (e.g. `/{uc}/similarity/<x>`) against a short code in place
 * of the pseudonym: the code is resolved through the patient directory (like `/{uc}/patients/<x>`)
 * and the address replaced by the pseudonym form. Anything that is not a short code passes through.
 * An unresolved value is never shown as if it were a patient.
 */
const props = defineProps<{
    useCase: string,
    patientId: string,
    /** Target for a resolved pseudonym, e.g. `(id) => \`/mtb/similarity/${encodeURIComponent(id)}\``. */
    to: (pseudonym: string) => string
}>();
type PatientCodeState = 'pass' | 'loading' | 'miss' | 'error' | 'denied' | 'choice';
const emit = defineEmits<{ state: [state: PatientCodeState] }>();

defineSlots<{ default?: () => unknown }>();

const store = usePatientDirectoryStore();
const tracker = useQuerySessionStore();
const router = useRouter();
const initial = (): PatientCodeState => (isPatientShortCode(props.patientId) ? 'loading' : 'pass');
const state = ref<PatientCodeState>(initial());
const candidates = ref<PatientDirectoryEntry[]>([]);
let generation = 0;
let mounted = false;

async function resolve() {
    const version = ++generation;
    const value = props.patientId.trim();

    if (!isPatientShortCode(value)) {
        state.value = 'pass';

        return;
    }

    state.value = 'loading';

    try {
        // A full pseudonym that happens to look like a short code wins.
        const exact = await store.lookupPatient(props.useCase, value, undefined, true);

        if (version !== generation) {
            return;
        }

        const isPseudonym = exact.entries.some((entry) => entry.id === value);

        if (isPseudonym) {
            state.value = 'pass';

            return;
        }

        const byCode = (await store.lookupPatient(props.useCase, value)).entries;

        if (version !== generation) {
            return;
        }

        if (byCode.length === 1) {
            await router.replace(props.to(byCode[0]!.id));

            return;
        }

        candidates.value = byCode;
        state.value = byCode.length > 1 ? 'choice' : 'miss';
    } catch (error) {
        if (version === generation) {
            state.value = isClientError(error) && error.response?.status === 403 ? 'denied' : 'error';
        }
    }
}

watch(state, (value) => emit('state', value), { immediate: true });
onMounted(() => {
    mounted = true;

    if (state.value === 'loading') {
        void resolve();
    }
});
watch(() => [props.patientId, props.useCase], () => {
    if (mounted) {
        void resolve();
    }
});
onBeforeUnmount(() => {
    generation++;

    if (state.value !== 'pass' && tracker.session?.id === store.sessions[props.useCase]?.queryId) {
        tracker.unTrack();
    }
});
</script>
<template>
    <slot v-if="state === 'pass'" />
    <div
        v-else
        class="min-w-0 text-sm text-fg"
    >
        <p
            v-if="state === 'loading'"
            role="status"
            aria-busy="true"
        >
            <VCIcon
                name="fa6-solid:spinner"
                class="animate-spin"
                aria-hidden="true"
            />
            Kurzkennung <span class="font-mono font-bold">{{ patientId.trim().toUpperCase() }}</span> wird aufgelöst …
        </p>
        <template v-else-if="state === 'choice'">
            <p role="status">
                Die Kurzkennung <span class="font-mono font-bold">{{ patientId.trim().toUpperCase() }}</span> ist mehrfach vergeben.
                Bitte den Patienten wählen:
            </p>
            <ul class="mt-2 flex flex-col gap-1">
                <li
                    v-for="entry in candidates"
                    :key="entry.id"
                >
                    <RouterLink
                        :to="to(entry.id)"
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
            v-else-if="state === 'miss'"
            role="status"
        >
            Kein Patient mit der Kurzkennung <span class="font-mono font-bold">{{ patientId.trim().toUpperCase() }}</span> gefunden.
        </p>
        <p
            v-else-if="state === 'denied'"
            role="status"
        >
            Die Kurzkennung <span class="font-mono font-bold">{{ patientId.trim().toUpperCase() }}</span> kann nicht aufgelöst werden:
            keine Berechtigung für die eigenen Fälle. Bitte den Link mit dem vollständigen Pseudonym verwenden.
        </p>
        <div
            v-else
            role="alert"
        >
            Die Kurzkennung <span class="font-mono font-bold">{{ patientId.trim().toUpperCase() }}</span> konnte nicht aufgelöst werden.
            <VCButton
                size="sm"
                color="neutral"
                variant="outline"
                @click="resolve"
            >
                Erneut versuchen
            </VCButton>
        </div>
    </div>
</template>
