<script setup lang="ts">
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import type { Explanation } from '@dnpm-dip/http-kit';
import { computed, ref, watch } from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { formatDate } from '../../../utils';

const props = defineProps<{
    explanation : Explanation,
    /** Name of the criterion; heads rows whose items carry no group of their own. */
    label? : string
}>();
const sides = ['query', 'candidate'] as const;
const opened = ref({ query: true, candidate: true });
const oneSided = computed(() => props.explanation.matches.filter((m) => !m.query || !m.candidate));

watch(() => props.explanation, () => {
    for (const side of sides) {
        opened.value[side] = oneSided.value.filter((m) => m[side]).length <= 5;
    }
}, { immediate: true });

function parts(value : string) {
    return value.split(/(\(?\d{4}-\d{2}(?:-\d{2})?\)?)/g).map((text) => {
        const date = /^\(?\d{4}-\d{2}(?:-\d{2})?\)?$/.test(text);

        return { text: date ? text.replace(/\d{4}-\d{2}(?:-\d{2})?/, (iso) => formatDate(iso)) : text, date };
    });
}
function feature(value : Explanation['matches'][number]['query']) {
    return value ? `${value.display}${value.code !== null && value.code !== value.display ? ` (${value.code})` : ''}` : '–';
}
</script>
<template>
    <div
        v-if="explanation.matches.length || explanation.facts.length || explanation.notes.length"
        role="rowgroup"
        class="contents"
    >
        <template
            v-for="(match, index) in explanation.matches.filter(m => m.query && m.candidate)"
            :key="index"
        >
            <div
                v-if="match.group && match.group !== explanation.matches.filter(m => m.query && m.candidate)[index - 1]?.group"
                role="row"
                class="col-span-full"
            >
                <span
                    role="cell"
                    aria-colspan="4"
                    class="section-label"
                >{{ match.group }}</span>
            </div>
            <div
                role="row"
                class="col-span-full grid grid-cols-subgrid gap-y-1 py-1"
            >
                <span
                    role="rowheader"
                    class="max-sm:sr-only"
                ><span class="sr-only">{{ match.group ?? label ?? 'Merkmal' }}</span></span>
                <span
                    v-for="side in sides"
                    :key="side"
                    role="cell"
                    class="min-w-0 text-sm font-light"
                >
                    <template
                        v-for="(part, partIndex) in parts(feature(match[side]))"
                        :key="partIndex"
                    ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template>
                    {{ ' ' }}<span
                        v-if="match[side]?.detail"
                        class="block text-xs font-normal text-fg-muted"
                    ><template
                        v-for="(part, partIndex) in parts(match[side]?.detail ?? '')"
                        :key="partIndex"
                    ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template></span>
                </span>
                <span
                    role="cell"
                    class="col-span-2 text-xs font-normal text-fg-muted sm:col-span-1"
                >
                    <template v-if="match.relation?.tone === 'CONFLICT'"><VCIcon
                        name="fa6-solid:triangle-exclamation"
                        aria-hidden="true"
                    /> Widerspruch: </template>
                    <template v-else-if="match.relation?.tone === 'EXACT'"><span aria-hidden="true">= </span></template>
                    <template v-else-if="match.relation?.tone === 'PARTIAL'"><span aria-hidden="true">≈ </span></template>{{ match.relation?.text }}
                </span>
            </div>
        </template>
        <template
            v-for="(fact, index) in explanation.facts"
            :key="fact.key"
        >
            <div
                v-if="fact.group && fact.group !== explanation.facts[index - 1]?.group"
                role="row"
                class="col-span-full"
            >
                <span
                    role="cell"
                    aria-colspan="4"
                    class="section-label"
                >{{ fact.group }}</span>
            </div>
            <div
                role="row"
                class="col-span-full grid grid-cols-subgrid gap-y-1 py-1"
            >
                <span
                    role="rowheader"
                    class="col-span-2 text-xs font-medium text-fg-muted sm:col-span-1"
                >{{ fact.label }}</span>
                <span
                    v-for="side in sides"
                    :key="side"
                    role="cell"
                    class="text-sm font-light"
                >
                    <template
                        v-for="(part, partIndex) in parts(fact[side]?.display ?? '–')"
                        :key="partIndex"
                    ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template>
                    {{ ' ' }}<span
                        v-if="fact.used === false"
                        class="text-xs font-normal text-fg-muted whitespace-nowrap"
                    >(nicht gewertet)</span>
                </span>
                <span
                    role="cell"
                    class="col-span-2 text-xs font-normal text-fg-muted sm:col-span-1"
                ><template v-if="fact.query?.display && fact.query.display === fact.candidate?.display"><span
                    aria-hidden="true"
                >= </span>gleich</template></span>
            </div>
        </template>
        <div
            v-for="(note, index) in explanation.notes"
            :key="index"
            role="row"
            class="col-span-full grid grid-cols-subgrid py-1"
        >
            <span
                role="cell"
                aria-colindex="2"
                aria-colspan="3"
                class="col-span-2 sm:col-span-3 sm:col-start-2"
            >
                <span
                    v-if="note.group && note.group !== explanation.notes[index - 1]?.group"
                    class="section-label block"
                >{{ note.group }}</span>
                <VCIcon
                    v-if="note.tone === 'WARN' || note.tone === 'CONFLICT'"
                    name="fa6-solid:triangle-exclamation"
                    aria-hidden="true"
                />
                {{ note.tone === 'WARN' ? 'Hinweis: ' : note.tone === 'CONFLICT' ? 'Widerspruch: ' : '' }}{{ note.text }}
            </span>
        </div>
        <div
            v-if="oneSided.length"
            role="row"
            class="col-span-full grid grid-cols-subgrid gap-y-1 py-1"
        >
            <span
                role="rowheader"
                class="max-sm:sr-only"
            ><span class="sr-only">{{ label ? `${label}: ohne Gegenstück` : 'Ohne Gegenstück' }}</span></span>
            <div
                v-for="side in sides"
                :key="side"
                role="cell"
                class="min-w-0"
                :aria-colindex="side === 'query' ? 2 : 3"
            >
                <template v-if="oneSided.some(m => m[side])">
                    <VCButton
                        :theme-class="{ root: extend(similarityFocus) }"
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        class="-ms-2 max-w-full text-left"
                        :aria-expanded="opened[side]"
                        @click="opened[side] = !opened[side]"
                    >
                        <span class="whitespace-nowrap">
                            {{ side === 'query' ? 'Nur beim Indexpatienten' : 'Nur beim Vergleichsfall' }}
                            ({{ oneSided.filter(m => m[side]).length }})
                        </span>
                        <template #trailing>
                            <VCIcon
                                :name="opened[side] ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                                aria-hidden="true"
                            />
                        </template>
                    </VCButton>
                    <div
                        v-if="opened[side]"
                        class="space-y-1"
                    >
                        <template
                            v-for="(match, index) in oneSided.filter(m => m[side])"
                            :key="index"
                        >
                            <span
                                v-if="match.group && match.group !== oneSided.filter(m => m[side])[index - 1]?.group"
                                class="section-label block"
                            >{{ match.group }}</span>
                            <p class="text-sm font-light">
                                <template
                                    v-for="(part, partIndex) in parts(feature(match[side]))"
                                    :key="partIndex"
                                >
                                    <span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span>
                                </template><span
                                    v-if="match[side]?.detail"
                                    class="block text-xs font-normal text-fg-muted"
                                ><template
                                    v-for="(part, partIndex) in parts(match[side]?.detail ?? '')"
                                    :key="partIndex"
                                ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template></span>
                            </p>
                        </template>
                    </div>
                </template>
            </div>
        </div>
    </div>
</template>
