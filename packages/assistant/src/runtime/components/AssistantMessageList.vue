<script lang="ts">
import { VCEmptyState } from '@vuecs/elements';
import {
    type PropType,
    computed,
    defineComponent,
} from 'vue';
import type { IAssistantMessage } from '../composables/types';
import type { UseCase } from '../shared/types';
import AssistantMessage from './AssistantMessage.vue';

const EXAMPLES: Record<UseCase, string[]> = {
    mtb: [
        'Wie viele Patienten mit Lungenkarzinom (C34) haben eine KRAS-Mutation?',
        'Wie ist die Altersverteilung bei Darmkrebs?',
        'Welche Genveränderungen sind bei Lungenkarzinom am häufigsten?',
    ],
    rd: [
        'Wie viele Fälle mit Marfan-Syndrom gibt es?',
        'Welche HPO-Merkmale sind bei Epilepsie häufig?',
        'Wie ist die Altersverteilung bei Marfan-Syndrom?',
    ],
};

export default defineComponent({
    components: {
        AssistantMessage,
        VCEmptyState,
    },
    props: {
        messages: {
            type: Array as PropType<IAssistantMessage[]>,
            required: true,
        },
        useCase: {
            type: String as PropType<UseCase>,
            required: true,
        },
        conversationId: {
            type: String,
            default: '',
        },
        busy: {
            type: Boolean,
            default: false,
        },
        disabled: {
            type: Boolean,
            default: false,
        },
    },
    emits: ['ask'],
    setup(props) {
        const examples = computed(() => EXAMPLES[props.useCase]);

        return { examples };
    },
});
</script>
<template>
    <div
        class="flex flex-col gap-3"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
    >
        <template v-if="messages.length === 0 && !disabled">
            <VCEmptyState
                icon="fa6-solid:comment-dots"
                title="Wie kann ich helfen?"
                description="Wählen Sie eine Beispielfrage oder stellen Sie eine eigene Frage."
            />
            <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                <button
                    v-for="example in examples"
                    :key="example"
                    type="button"
                    class="entity-card cursor-pointer text-left transition-colors hover:border-primary-500"
                    @click="$emit('ask', example)"
                >
                    {{ example }}
                </button>
            </div>
        </template>
        <AssistantMessage
            v-for="(message, index) in messages"
            :key="message.id"
            :message="message"
            :conversation-id="conversationId"
            :busy="busy && index === messages.length - 1"
        />
    </div>
</template>
