<script setup lang="ts">
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { onMounted, ref, useId } from 'vue';
import { useToast } from '../../../composables/toast';

// Shows the full pseudonym on request (keyboard, touch and screen readers cannot reach a hover title).
defineProps<{ pseudonym: string }>();

const open = ref(false);
const id = `pseudonym-${useId()}`;
const canCopy = ref(false);
const toast = useToast();

onMounted(() => {
    canCopy.value = typeof navigator !== 'undefined' && !!navigator.clipboard;
});

async function copy(value: string) {
    try {
        await navigator.clipboard.writeText(value);
        toast.show('Pseudonym kopiert.');
    } catch {
        toast.show('Das Pseudonym konnte nicht kopiert werden.', { variant: 'danger' });
    }
}
</script>

<template>
    <div class="text-sm">
        <button
            type="button"
            class="inline-flex min-h-6 items-center gap-1 text-xs text-fg-muted hover:text-fg hover:underline"
            :aria-expanded="open ? 'true' : 'false'"
            :aria-controls="id"
            @click="open = !open"
        >
            <VCIcon
                :name="open ? 'fa6-solid:chevron-down' : 'fa6-solid:chevron-right'"
                aria-hidden="true"
            />
            Pseudonym anzeigen
        </button>
        <div
            v-show="open"
            :id="id"
            class="mt-1 flex flex-wrap items-center gap-2"
        >
            <code class="select-all break-all font-mono text-xs text-fg">{{ pseudonym }}</code>
            <VCButton
                v-if="canCopy"
                type="button"
                size="xs"
                color="neutral"
                variant="soft"
                @click="copy(pseudonym)"
            >
                <VCIcon
                    name="fa6-solid:copy"
                    aria-hidden="true"
                    class="me-1"
                />Pseudonym kopieren
            </VCButton>
        </div>
    </div>
</template>
