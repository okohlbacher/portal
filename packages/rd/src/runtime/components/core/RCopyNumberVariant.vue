<!--
  - Copyright (c) 2024.
  - Author Peter Placzek (tada5hi)
  - For the full copyright and license information,
  - view the LICENSE file that was distributed with this source code.
  -->

<script lang="ts">
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { CopyNumberVariant } from '../../domains';
import RVariant from './RVariant.vue';

export default defineComponent({
    components: { RVariant },
    props: {
        entity: {
            type: Object as PropType<CopyNumberVariant>,
            required: true,
        },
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
                <small>{{ typeof entity.chromosome === 'string' ? entity.chromosome : entity.chromosome.display || entity.chromosome.code }}</small>
            </div>
        </div>
        <div
            v-if="entity.startPosition"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Startposition</strong>
            </div>
            <div class="ms-1">
                <small>{{ entity.startPosition }}</small>
            </div>
        </div>
        <div
            v-if="entity.endPosition"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Endposition</strong>
            </div>
            <div class="ms-1">
                <small>{{ entity.endPosition }}</small>
            </div>
        </div>
        <div
            v-if="entity.type"
            class="flex grow items-center flex-row"
        >
            <div>
                <strong>Typ</strong>
            </div>
            <div class="ms-1">
                <small>{{ entity.type.display || entity.type.code }}</small>
            </div>
        </div>
    </RVariant>
</template>
