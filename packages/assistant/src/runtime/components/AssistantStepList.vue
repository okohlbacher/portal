<script lang="ts">
import { VCIcon } from '@vuecs/icon';
import {
    type PropType,
    defineComponent,
    ref,
    useId,
} from 'vue';
import type { IAssistantStepState } from '../composables/types';

export default defineComponent({
    components: { VCIcon },
    props: {
        steps: {
            type: Array as PropType<IAssistantStepState[]>,
            required: true,
        },
    },
    setup() {
        const id = useId();
        const extended = ref(false);
        const toggle = () => {
            extended.value = !extended.value;
        };

        return {
            bodyId: `${id}-steps`,
            extended,
            toggle,
        };
    },
});
</script>
<template>
    <section
        v-if="steps.length > 0"
        class="text-sm"
    >
        <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-2 text-left font-medium text-fg-muted"
            :aria-expanded="extended"
            :aria-controls="bodyId"
            @click="toggle"
        >
            <VCIcon name="fa6-solid:list-check" />
            Verarbeitungsschritte ({{ steps.length }})
            <VCIcon
                class="ms-auto"
                :name="extended ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
            />
        </button>
        <div
            v-if="extended"
            :id="bodyId"
            class="mt-2 flex flex-col gap-2 border-t border-border pt-2"
        >
            <div
                v-for="step in steps"
                :key="step.id"
                class="flex items-start gap-2"
            >
                <VCIcon
                    v-if="step.status === 'running'"
                    name="fa6-solid:spinner"
                    class="assistant-spinner mt-1 shrink-0 text-fg-muted"
                    aria-label="In Bearbeitung"
                />
                <VCIcon
                    v-else-if="step.status === 'ok'"
                    name="fa6-solid:check"
                    class="mt-1 shrink-0 text-success-600"
                    aria-label="Abgeschlossen"
                />
                <VCIcon
                    v-else-if="step.status === 'aborted'"
                    name="fa6-solid:ban"
                    class="mt-1 shrink-0 text-fg-muted"
                    aria-label="Abgebrochen"
                />
                <VCIcon
                    v-else
                    name="fa6-solid:xmark"
                    class="mt-1 shrink-0 text-error-600"
                    aria-label="Fehlgeschlagen"
                />
                <div class="min-w-0">
                    <div>{{ step.label }}</div>
                    <div
                        v-if="step.summary"
                        class="text-xs text-fg-muted"
                    >
                        {{ step.summary }}
                    </div>
                </div>
            </div>
        </div>
    </section>
</template>
<style scoped>
.assistant-spinner {
    animation: assistant-spin 1s linear infinite;
}

@keyframes assistant-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (prefers-reduced-motion: reduce) {
    .assistant-spinner {
        animation: none;
    }
}
</style>
