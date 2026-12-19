<!--
  - Copyright (c) 2024.
  - Author Peter Placzek (tada5hi)
  - For the full copyright and license information,
  - view the LICENSE file that was distributed with this source code.
  -->

<script lang="ts">
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { SmallVariant } from '../../domains';
import RVariant from './RVariant.vue';

export default defineComponent({
    components: { RVariant },
    props: {
        entity: {
            type: Object as PropType<SmallVariant>,
            required: true,
        },
    },
    setup() {
        // The backend sends the chromosome as a plain string ("chr15"), the type declares a coding.
        const chromosomeText = (value: SmallVariant['chromosome'] | string) => (typeof value === 'string' ? value : value.display || value.code);

        return { chromosomeText };
    },
});
</script>
<template>
    <RVariant :entity="entity">
        <div
            v-if="entity.chromosome"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Chromosom</strong>
            </div>
            <div class="ms-1">
                <small>{{ chromosomeText(entity.chromosome) }}</small>
            </div>
        </div>
        <div
            v-if="entity.startPosition || entity.endPosition"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Position</strong>
            </div>
            <div class="ms-1 flex flex-row gap-1">
                <template v-if="entity.startPosition">
                    <small>{{ entity.startPosition }}</small>
                </template>
                <span
                    v-if="entity.startPosition && entity.endPosition"
                    aria-hidden="true"
                >–</span>
                <template v-if="entity.endPosition">
                    <small>{{ entity.endPosition }}</small>
                </template>
            </div>
        </div>
        <div
            v-if="entity.ref"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Ref</strong>
            </div>
            <div class="ms-1">
                <small>{{ entity.ref }}</small>
            </div>
        </div>
        <div
            v-if="entity.alt"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Alt</strong>
            </div>
            <div class="ms-1">
                <small>{{ entity.alt }}</small>
            </div>
        </div>
    </RVariant>
</template>
