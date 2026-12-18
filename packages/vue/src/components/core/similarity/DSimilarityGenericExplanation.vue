<script setup lang="ts">
import { extend } from '@vuecs/core';
import {
    marker,
    numberText,
    similarityFocus,
    toneIcon,
} from './utils';
import { VCIcon } from '@vuecs/icon';
import type { Explanation } from '@dnpm-dip/http-kit';
import { computed, ref, watch } from 'vue';
import { VCButton } from '@vuecs/button';
import DSimilarityComparisonItems from './DSimilarityComparisonItems.vue';

const props = defineProps<{
    explanation : Explanation,
    variant? : 'full' | 'compare',
    label? : string
}>();
function feature(ref : { display : string, code : string | null } | null) {
    return ref ? `${ref.display}${ref.code !== null && ref.code !== ref.display ? ` (${ref.code})` : ''}` : '–';
}
function score(value : number | null) {
    return value !== null ? `Teilwert ${numberText(value)}` : '';
}
const oneSided = computed(() => props.explanation.matches.filter((m) => !m.query || !m.candidate));
const opened = ref({ query: true, candidate: true });

watch(() => props.explanation, () => {
    for (const side of ['query', 'candidate'] as const) {
        opened.value[side] = oneSided.value.filter((m) => m[side]).length <= 5;
    }
}, { immediate: true });

const collections = computed(() => [
    props.explanation.matches.filter((m) => m.query && m.candidate).map((m) => ({
        group: m.group,
        tone: m.relation?.tone ?? 'NONE',
        text: `${feature(m.query)} / ${feature(m.candidate)}${m.relation ? ` · ${m.relation.text}` : ''}`,
        title: [score(m.score), m.relation?.level !== null && m.relation?.level !== undefined ? `Vergleichsstufe ${m.relation.level}` : ''].filter(Boolean).join(' · '),
        detail: [m.query?.detail, m.candidate?.detail].filter(Boolean).join(' / '),
    })),
    props.explanation.facts.map((f) => ({
        group: f.group,
        tone: 'NONE',
        text: `${f.label}: ${f.query?.display ?? '–'} / ${f.candidate?.display ?? '–'}`,
        title: score(f.score),
        detail: [f.used === false ? '(nicht gewertet)' : ''].filter(Boolean).join(' · '),
    })),
    props.explanation.notes.map((n) => ({
        group: n.group,
        tone: n.tone,
        text: n.text,
        title: '',
        detail: '',
    })),
]);

</script>
<template>
    <DSimilarityComparisonItems
        v-if="variant === 'compare'"
        :explanation="explanation"
        :label="label"
    />
    <div
        v-else
        class="space-y-2"
    >
        <template
            v-for="(items, collection) in collections"
            :key="collection"
        >
            <template
                v-for="(item, index) in items"
                :key="index"
            >
                <h4
                    v-if="item.group && (index === 0 || item.group !== items[index - 1]?.group)"
                    class="section-label w-full"
                >
                    {{ item.group }}
                </h4>
                <span
                    class="block text-sm"
                    :data-tone="item.tone"
                    :title="item.title"
                >
                    <VCIcon
                        v-if="toneIcon(item.tone)"
                        :name="toneIcon(item.tone)!"
                        aria-hidden="true"
                    />
                    {{ marker(item.tone) }}{{ item.text }} <span
                        v-if="item.detail"
                        class="text-fg-muted"
                    >{{ item.detail }}</span>
                </span>
            </template>
            <template v-if="collection === 0">
                <div
                    v-for="side in (['query', 'candidate'] as const).filter((side) => oneSided.some((m) => m[side]))"
                    :key="side"
                >
                    <VCButton
                        :theme-class="{ root: extend(similarityFocus) }"
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        :aria-expanded="opened[side]"
                        @click="opened[side] = !opened[side]"
                    >
                        <span class="whitespace-nowrap">
                            {{ side === 'query' ? 'Nur beim Indexpatienten' : 'Nur beim Vergleichsfall' }}
                            ({{ oneSided.filter((m) => m[side]).length }})
                        </span>
                        <template #trailing>
                            <VCIcon
                                :name="opened[side] ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                                aria-hidden="true"
                            />
                        </template>
                    </VCButton>
                    <div v-if="opened[side]">
                        <template
                            v-for="(match, index) in oneSided.filter((m) => m[side])"
                            :key="index"
                        >
                            <h4
                                v-if="match.group && (index === 0 || match.group !== oneSided.filter((m) => m[side])[index - 1]?.group)"
                                class="section-label"
                            >
                                {{ match.group }}
                            </h4>
                            <p class="text-sm">
                                {{ feature(match[side]) }}
                            </p>
                        </template>
                    </div>
                </div>
            </template>
        </template>
    </div>
</template>
