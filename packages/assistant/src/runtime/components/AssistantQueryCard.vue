<script lang="ts">
import { DFact } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import {
    type PropType,
    computed,
    defineComponent,
    onBeforeUnmount,
    onMounted,
    ref,
    resolveComponent,
    watch,
} from 'vue';
import type { IQueryCard } from '../shared/types';

// setTimeout fires at once for delays beyond 2^31 - 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;

export default defineComponent({
    components: {
        DFact,
        VCButton,
        VCIcon,
    },
    props: {
        card: {
            type: Object as PropType<IQueryCard>,
            required: true,
        },
    },
    setup(props) {
        const NuxtLink = resolveComponent('NuxtLink');
        const now = ref(Date.now());
        let timer: ReturnType<typeof setTimeout> | undefined;
        const expiresAt = computed(() => Date.parse(props.card.expiresAt));
        const expired = computed(() => Number.isFinite(expiresAt.value) && expiresAt.value <= now.value);
        const schedule = () => {
            clearTimeout(timer);
            now.value = Date.now();

            if (Number.isFinite(expiresAt.value) && expiresAt.value > now.value) {
                timer = setTimeout(schedule, Math.min(expiresAt.value - now.value, MAX_TIMEOUT_MS));
            }
        };

        // Browser timers stop while the computer sleeps, so the timeout can fire long after expiresAt.
        const open = (event: MouseEvent) => {
            schedule();

            if (expired.value) {
                event.preventDefault();
            }
        };

        onMounted(() => {
            schedule();
            document.addEventListener('visibilitychange', schedule);
            window.addEventListener('focus', schedule);
        });
        watch(expiresAt, schedule);
        onBeforeUnmount(() => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', schedule);
            window.removeEventListener('focus', schedule);
        });

        const formatCount = (value: number) => value.toLocaleString('de-DE');

        return {
            NuxtLink,
            expired,
            formatCount,
            open,
        };
    },
});
</script>
<template>
    <article class="entity-card">
        <h6 class="section-label">
            <VCIcon name="fa6-solid:magnifying-glass-chart" />
            Abfrage
        </h6>
        <p class="mb-3">
            {{ card.statement }}
        </p>
        <div
            v-if="card.criteria.length > 0"
            class="mb-3 flex flex-col gap-2"
        >
            <DFact
                v-for="criterion in card.criteria"
                :key="criterion.label"
                :label="criterion.label"
            >
                <span class="flex flex-wrap items-center gap-1">
                    <template
                        v-for="(value, index) in criterion.values"
                        :key="`${value}-${index}`"
                    >
                        <span
                            v-if="index > 0"
                            class="text-xs text-fg-muted"
                        >
                            {{ criterion.operator === 'and' ? 'und' : 'oder' }}
                        </span>
                        <span class="inline-flex rounded-full border border-border bg-bg px-2 py-0.5 text-xs">
                            {{ value }}
                        </span>
                    </template>
                </span>
            </DFact>
        </div>
        <div class="mb-3 flex flex-wrap gap-4">
            <DFact label="Treffer">
                {{ formatCount(card.count) }}
            </DFact>
            <DFact
                v-if="card.total !== undefined"
                :label="card.useCase === 'rd' ? 'Fälle insgesamt' : 'Patienten insgesamt'"
            >
                {{ formatCount(card.total) }}
            </DFact>
        </div>
        <p
            v-if="card.url && expired"
            class="mb-0 text-sm text-fg-muted"
        >
            Die Abfrage-Sitzung ist abgelaufen. Stellen Sie die Frage erneut, um sie neu anzulegen.
        </p>
        <VCButton
            v-else-if="card.url"
            :as="NuxtLink"
            :to="card.url"
            target="_blank"
            rel="noopener"
            size="sm"
            color="primary"
            @click="open"
        >
            <VCIcon name="fa6-solid:arrow-up-right-from-square" />
            Im Abfragebereich öffnen
            <span class="sr-only">(öffnet in einem neuen Tab)</span>
        </VCButton>
        <p
            v-else
            class="mb-0 text-sm text-fg-muted"
        >
            Keine Treffer – es wurde keine Abfrage angelegt.
        </p>
    </article>
</template>
