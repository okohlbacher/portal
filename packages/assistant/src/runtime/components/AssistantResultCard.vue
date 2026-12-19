<script lang="ts">
import type {
    ConceptCountValue,
    KeyValueRecord,
} from '@dnpm-dip/http-kit';
import { DKVChartTableSwitch } from '@dnpm-dip/vue';
import {
    type PropType,
    computed,
    defineComponent,
} from 'vue';
import type { ResultCard } from '../shared/types';

export default defineComponent({
    components: { DKVChartTableSwitch },
    props: {
        card: {
            type: Object as PropType<ResultCard>,
            required: true,
        },
    },
    setup(props) {
        const distributionData = computed<KeyValueRecord<string, ConceptCountValue>[]>(() => {
            if (props.card.kind !== 'distribution') {
                return [];
            }

            const rows = props.card.rows.map((row) => ({
                key: row.label,
                value: {
                    count: row.count,
                    percent: row.percent,
                },
            }));

            if (props.card.other) {
                rows.push({
                    key: 'Sonstige',
                    value: {
                        count: props.card.other.count,
                        percent: props.card.other.percent,
                    },
                });
            }

            return rows;
        });

        return { distributionData };
    },
});
</script>
<template>
    <article class="entity-card">
        <template v-if="card.kind === 'distribution'">
            <h6 class="section-label text-center">
                {{ card.title }} · {{ card.unit }} (N = {{ card.total }})
            </h6>
            <DKVChartTableSwitch
                :data="distributionData"
                :key-label="card.keyLabel"
                value-label="Anzahl [n]"
                percent-label="Anteil [%]"
                x-axis-label="Anzahl [n]"
            />
        </template>
        <template v-else>
            <h6 class="section-label">
                {{ card.title }} · {{ card.unit }}
            </h6>
            <div class="overflow-x-auto">
                <table class="w-full border-collapse text-sm">
                    <thead>
                        <tr class="border-b border-border">
                            <th
                                v-for="(column, index) in card.columns"
                                :key="index"
                                scope="col"
                                class="px-3 py-2 text-left font-semibold"
                            >
                                {{ column }}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="(row, rowIndex) in card.rows"
                            :key="rowIndex"
                            class="border-b border-border-muted last:border-b-0"
                        >
                            <td
                                v-for="(value, columnIndex) in row"
                                :key="columnIndex"
                                class="px-3 py-2"
                            >
                                {{ value }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p
                v-if="card.note"
                class="mb-0 mt-2 text-xs text-fg-muted"
            >
                {{ card.note }}
            </p>
        </template>
    </article>
</template>
