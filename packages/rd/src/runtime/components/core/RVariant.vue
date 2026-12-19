<script lang="ts">
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import { acmgDisplay, codingDisplay } from '@dnpm-dip/vue';
import type { Variant } from '../../domains';

type Publication = NonNullable<Variant['publications']>[number];

function publicationOf(item: Publication) {
    const id = String(item.extId?.value ?? item.id ?? '');
    const pubmed = /^\d+$/.test(id) && (!item.extId?.system || item.extId.system.includes('pubmed'));

    return {
        text: pubmed ? `PMID ${id}` : id || item.type || '',
        url: pubmed ? `https://pubmed.ncbi.nlm.nih.gov/${id}/` : undefined,
    };
}

// HGVS changes: the code is the notation; the backend sometimes sends a plain string instead of a coding.
function changeText(value?: { code?: string, display?: string } | string | null) {
    if (!value) {
        return '';
    }

    return typeof value === 'string' ? value : value.code || value.display || '';
}

export default defineComponent({
    props: {
        entity: {
            type: Object as PropType<Variant>,
            required: true,
        },
    },
    setup() {
        return {
            acmgDisplay,
            changeText, 
            codingDisplay, 
            publicationOf, 
        };
    },
});
</script>
<template>
    <div class="entity-card w-full">
        <div class="mt-2 flex flex-col">
            <div class="flex justify-between mb-2 flex-col">
                <div v-if="entity.genes?.length">
                    <strong>{{ (entity.genes?.length ?? 0) > 1 ? 'Gene' : 'Gen' }}</strong>
                    <template
                        v-for="(item, idx) in entity.genes"
                        :key="item.code"
                    >
                        {{ idx > 0 ? ', ' : '' }} {{ item.display || item.code }}
                    </template>
                </div>

                <div
                    v-if="changeText(entity.cDNAChange)"
                    class="flex grow items-center flex-row"
                >
                    <div>
                        <strong>
                            kodierende DNA-Änderung
                        </strong>
                    </div>
                    <div class="ms-1">
                        <small>{{ changeText(entity.cDNAChange) }}</small>
                    </div>
                </div>
                <div
                    v-if="changeText(entity.gDNAChange)"
                    class="flex grow items-center flex-row"
                >
                    <div>
                        <strong>genomische DNA-Änderung</strong>
                    </div>
                    <div class="ms-1">
                        <small>{{ changeText(entity.gDNAChange) }}</small>
                    </div>
                </div>
                <div
                    v-if="changeText(entity.proteinChange)"
                    class="flex grow items-center flex-row"
                >
                    <div>
                        <strong>Proteinänderung</strong>
                    </div>
                    <div class="ms-1">
                        <small>{{ changeText(entity.proteinChange) }}</small>
                    </div>
                </div>
                <div v-if="acmgDisplay(entity.acmgClass)">
                    <strong>ACMG-Klasse</strong> {{ acmgDisplay(entity.acmgClass) }}
                </div>
                <div v-if="entity.acmgCriteria?.length">
                    <strong>ACMG-Kriterium</strong>
                    <template
                        v-for="(item, idx) in entity.acmgCriteria"
                        :key="item.code"
                    >
                        {{ idx > 0 ? ', ' : '' }} {{ item.display || item.code }}
                    </template>
                </div>
                <div v-if="codingDisplay(entity.zygosity)">
                    <strong>Zygotie</strong> {{ codingDisplay(entity.zygosity) }}
                </div>
                <div v-if="codingDisplay(entity.segregationAnalysis)">
                    <strong>Segregationsanalyse</strong> {{ codingDisplay(entity.segregationAnalysis) }}
                </div>
                <div v-if="codingDisplay(entity.modeOfInheritance)">
                    <strong>Vererbungsmodus</strong> {{ codingDisplay(entity.modeOfInheritance) }}
                </div>
                <div v-if="codingDisplay(entity.significance)">
                    <strong>Signifikanz</strong> {{ codingDisplay(entity.significance) }}
                </div>
                <div v-if="entity.clinVarID?.length">
                    <strong>ClinVar Zugangsnummer</strong>
                    <template
                        v-for="(item, idx) in entity.clinVarID"
                        :key="item"
                    >
                        {{ idx > 0 ? ', ' : '' }} {{ item }}
                    </template>
                </div>

                <div v-if="entity.publications?.length">
                    <strong>Publikationen</strong>

                    <template
                        v-for="(item, idx) in entity.publications"
                        :key="idx"
                    >
                        {{ idx > 0 ? ', ' : ' ' }}<a
                            v-if="publicationOf(item).url"
                            :href="publicationOf(item).url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="text-fg! underline! underline-offset-2 hover:decoration-2"
                            :title="`${publicationOf(item).text} in PubMed öffnen (neuer Tab)`"
                        >{{ publicationOf(item).text }}<span class="sr-only"> (neuer Tab)</span></a><template v-else>
                            {{ publicationOf(item).text }}
                        </template>
                    </template>
                </div>

                <slot :entity="entity" />
            </div>
        </div>
    </div>
</template>
