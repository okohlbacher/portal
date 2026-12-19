<script lang="ts">
import { VCAlert } from '@vuecs/elements';
import {
    type PropType,
    defineComponent,
} from 'vue';
import type { IAssistantMessage } from '../composables/types';
import AssistantAnswer from './AssistantAnswer.vue';
import AssistantFeedback from './AssistantFeedback.vue';
import AssistantQueryCard from './AssistantQueryCard.vue';
import AssistantResultCard from './AssistantResultCard.vue';
import AssistantStepList from './AssistantStepList.vue';

export default defineComponent({
    components: {
        AssistantAnswer,
        AssistantFeedback,
        AssistantQueryCard,
        AssistantResultCard,
        AssistantStepList,
        VCAlert,
    },
    props: {
        message: {
            type: Object as PropType<IAssistantMessage>,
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
    },
});
</script>
<template>
    <div
        v-if="message.role === 'user'"
        class="ms-auto max-w-3xl rounded-xl bg-primary-500/10 px-4 py-3"
    >
        <p class="mb-0 whitespace-pre-line">
            {{ message.text }}
        </p>
    </div>
    <article
        v-else
        class="entity-card flex flex-col gap-3"
        aria-label="Antwort des Assistenten"
    >
        <AssistantStepList :steps="message.steps" />
        <template
            v-for="(card, index) in message.cards"
            :key="'handle' in card ? `${card.handle}-${index}` : index"
        >
            <AssistantQueryCard
                v-if="!('kind' in card)"
                :card="card"
            />
            <AssistantResultCard
                v-else
                :card="card"
            />
        </template>
        <AssistantAnswer
            v-if="message.text || message.model || message.durationMs !== undefined"
            :text="message.text"
            :unverified-numbers="message.unverifiedNumbers"
            :model="message.model"
            :duration-ms="message.durationMs"
        />
        <VCAlert
            v-if="message.error"
            color="error"
            variant="soft"
            size="sm"
        >
            {{ message.error }}
        </VCAlert>
        <VCAlert
            v-if="message.notice"
            color="warning"
            variant="soft"
            size="sm"
        >
            {{ message.notice }}
        </VCAlert>
        <p
            v-if="busy && !message.text && !message.error && message.cards.length === 0"
            class="mb-0 text-sm text-fg-muted"
        >
            Der Assistent verarbeitet Ihre Frage …
        </p>
        <AssistantFeedback
            v-if="conversationId && message.turn !== undefined"
            :conversation-id="conversationId"
            :turn="message.turn"
        />
    </article>
</template>
