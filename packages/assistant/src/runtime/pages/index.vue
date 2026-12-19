<script lang="ts">
import { usePermissionCheck } from '@authup/client-web-kit';
import { PageMetaKey } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import { VCAlert } from '@vuecs/elements';
import { VCIcon } from '@vuecs/icon';
import {
    computed,
    watch,
} from 'vue';
import {
    createError,
    defineNuxtComponent,
    definePageMeta,
    useRuntimeConfig,
} from '#imports';
import AssistantComposer from '../components/AssistantComposer.vue';
import AssistantMessageList from '../components/AssistantMessageList.vue';
import AssistantNotice from '../components/AssistantNotice.vue';
import { useAssistantChat } from '../composables/useAssistantChat';
import { PermissionName } from '../shared/constants';
import type { UseCase } from '../shared/types';

export default defineNuxtComponent({
    components: {
        AssistantComposer,
        AssistantMessageList,
        AssistantNotice,
        VCAlert,
        VCButton,
        VCIcon,
    },
    setup() {
        definePageMeta({
            [PageMetaKey.REQUIRED_LOGGED_IN]: true,
            [PageMetaKey.REQUIRED_PERMISSIONS]: [
                PermissionName.MTB_QUERY_SUBMIT,
                PermissionName.RD_QUERY_SUBMIT,
            ],
        });

        if (!useRuntimeConfig().public.assistantEnabled) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Page Not Found',
                fatal: true,
            });
        }

        const mtbSubmit = usePermissionCheck({ name: PermissionName.MTB_QUERY_SUBMIT });
        const mtbRead = usePermissionCheck({ name: PermissionName.MTB_RESULT_SUMMARY_READ });
        const rdSubmit = usePermissionCheck({ name: PermissionName.RD_QUERY_SUBMIT });
        const rdRead = usePermissionCheck({ name: PermissionName.RD_RESULT_SUMMARY_READ });
        const availableUseCases = computed<UseCase[]>(() => {
            const items: UseCase[] = [];

            if (mtbSubmit.value && mtbRead.value) {
                items.push('mtb');
            }

            if (rdSubmit.value && rdRead.value) {
                items.push('rd');
            }

            return items;
        });
        const {
            messages,
            busy,
            conversationId,
            selectedUseCase,
            send,
            abort,
            reset,
        } = useAssistantChat();

        watch(availableUseCases, (items) => {
            const [first] = items;

            if (first && !items.includes(selectedUseCase.value)) {
                selectedUseCase.value = first;
            }
        }, { immediate: true });
        watch(selectedUseCase, () => reset());

        const ask = (text: string) => {
            if (availableUseCases.value.includes(selectedUseCase.value)) {
                send(text);
            }
        };

        return {
            abort,
            ask,
            availableUseCases,
            busy,
            conversationId,
            messages,
            reset,
            selectedUseCase,
        };
    },
});
</script>
<template>
    <div>
        <header class="mb-4 flex items-center gap-4">
            <span
                class="flex size-12 shrink-0 items-center justify-center rounded-xl
                       bg-gradient-to-br from-primary-500 to-primary-700 text-xl text-on-primary shadow-md"
            >
                <VCIcon name="fa6-solid:robot" />
            </span>
            <div class="min-w-0">
                <h1 class="mb-0 text-2xl font-bold tracking-tight">
                    Assistent
                </h1>
                <p class="mb-0 text-sm text-fg-muted">
                    Fragen an die Daten dieses Standorts
                </p>
            </div>
        </header>

        <AssistantNotice />

        <div
            v-if="availableUseCases.length > 0"
            class="mb-4 flex items-center gap-2"
            role="group"
            aria-label="Anwendungsfall"
        >
            <span class="me-1 text-sm text-fg-muted">Datenbereich</span>
            <VCButton
                v-for="item in availableUseCases"
                :key="item"
                type="button"
                size="sm"
                color="neutral"
                :variant="selectedUseCase === item ? 'solid' : 'soft'"
                :aria-pressed="selectedUseCase === item"
                @click="selectedUseCase = item"
            >
                {{ item.toUpperCase() }}
            </VCButton>
        </div>
        <VCAlert
            v-else
            color="warning"
            variant="soft"
            size="sm"
            class="mb-4"
        >
            Für keinen Datenbereich sind die Berechtigungen zum Erstellen von Abfragen und zum Lesen der Ergebnisse vorhanden.
        </VCAlert>

        <AssistantMessageList
            :messages="messages"
            :use-case="selectedUseCase"
            :conversation-id="conversationId"
            :busy="busy"
            :disabled="availableUseCases.length === 0"
            @ask="ask"
        />
        <AssistantComposer
            :busy="busy"
            :disabled="availableUseCases.length === 0"
            @submit="ask"
            @abort="abort"
            @reset="reset"
        />
    </div>
</template>
