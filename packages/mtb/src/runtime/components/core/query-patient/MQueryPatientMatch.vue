<!--
  - Copyright (c) 2024.
  - Author Peter Placzek (tada5hi)
  - For the full copyright and license information,
  - view the LICENSE file that was distributed with this source code.
  -->

<script lang="ts">
import { DFact, DSimilarityEntryButton } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import type { PropType } from 'vue';
import { 
    computed, 
    defineComponent, 
    ref, 
    resolveComponent, 
} from 'vue';
import type { PatientMatch } from '../../../domains';
import { injectHTTPClient } from '../../../core/http-client';
import MQueryCriteriaSummary from '../query-criteria/MQueryCriteriaSummary.vue';

export default defineComponent({
    components: {
        DFact,
        DSimilarityEntryButton,
        MQueryCriteriaSummary,
        VCButton,
        VCIcon,
    },
    props: {
        entity: {
            type: Object as PropType<PatientMatch>,
            required: true,
        },
        queryId: {
            type: String,
            required: true,
        },
        index: { type: Number },
    },
    setup(props) {
        const NuxtLink = resolveComponent('NuxtLink');
        const extended = ref<boolean>(true);

        const toggleExtended = () => {
            extended.value = !extended.value;
        };

        const id = computed(() => {
            if (typeof props.index === 'number' && Number.isSafeInteger(props.index)) {
                return props.index + 1;
            }

            return props.entity.id;
        });

        const vitalStatusClass = computed(() => {
            switch (props.entity.vitalStatus.code) {
                case 'alive':
                    return 'bg-success-500/10 text-success-600 dark:text-success-300';
                case 'deceased':
                    return 'bg-error-500/10 text-error-600 dark:text-error-200';
                default:
                    return 'bg-bg-elevated text-fg-muted';
            }
        });

        return {
            similarity: injectHTTPClient().similarity,
            NuxtLink,
            id,
            toggleExtended,
            extended,
            vitalStatusClass,
        };
    },
});
</script>
<template>
    <div class="entity-card w-full">
        <div class="flex items-center gap-3">
            <span
                class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-500/10
                       text-sm font-semibold text-primary-600 dark:text-fg"
            >
                {{ id }}
            </span>

            <div class="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2">
                <DFact
                    v-if="entity.managingSite"
                    label="Standort"
                    icon="fa6-solid:hospital"
                >
                    {{ entity.managingSite.display }}
                </DFact>
                <DFact
                    label="Alter"
                    icon="fa6-solid:cake-candles"
                >
                    {{ entity.age.value }}
                </DFact>
                <DFact
                    label="Geschlecht"
                    icon="fa6-solid:venus-mars"
                >
                    {{ entity.gender.display }}
                </DFact>
                <DFact
                    label="Vitalstatus"
                    icon="fa6-solid:heart-pulse"
                >
                    <span
                        class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
                        :class="vitalStatusClass"
                    >
                        {{ entity.vitalStatus.display }}
                    </span>
                </DFact>
            </div>

            <div class="flex shrink-0 gap-1">
                <DSimilarityEntryButton
                    size="xs"
                    :api="similarity"
                    use-case="MTB"
                    :to="`/mtb/similarity/${encodeURIComponent(entity.id)}`"
                    :return-to="`/mtb/query/${queryId}/patients/${encodeURIComponent(entity.id)}`"
                    :managing-site="entity.managingSite"
                />
                <VCButton
                    type="button"
                    size="xs"
                    color="neutral"
                    variant="soft"
                    :aria-expanded="extended ? 'true' : 'false'"
                    aria-label="Kriterien ein-/ausklappen"
                    @click.prevent="toggleExtended"
                >
                    <VCIcon :name="extended ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'" />
                </VCButton>

                <VCButton
                    :as="NuxtLink"
                    :to="'/mtb/query/'+ queryId + '/patients/' +entity.id"
                    size="xs"
                    color="primary"
                    title="Patient öffnen"
                >
                    <VCIcon name="fa6-solid:arrow-right" />
                </VCButton>
            </div>
        </div>

        <div
            v-if="extended && entity.matchingCriteria"
            class="mt-3 border-t border-border pt-3"
        >
            <MQueryCriteriaSummary
                :entity="entity.matchingCriteria"
                :direction="'horizontal'"
            />
        </div>
    </div>
</template>
