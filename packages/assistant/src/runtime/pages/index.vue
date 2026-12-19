<script lang="ts">
import { usePermissionCheck } from '@authup/client-web-kit';
import { PageMetaKey } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import { VCAlert } from '@vuecs/elements';
import { VCIcon } from '@vuecs/icon';
import {
    computed,
    ref,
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
import type { AssistantMode, UseCase } from '../shared/types';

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
        const careEnabled = !!useRuntimeConfig().public.assistantCareMode;
        const careChecks: Record<UseCase, ReturnType<typeof usePermissionCheck>[]> = {
            mtb: [
                usePermissionCheck({ name: PermissionName.MTB_PATIENT_RECORD_READ }),
                usePermissionCheck({ name: PermissionName.MTB_PATIENT_DIRECTORY_READ }),
            ],
            rd: [
                usePermissionCheck({ name: PermissionName.RD_PATIENT_RECORD_READ }),
                usePermissionCheck({ name: PermissionName.RD_PATIENT_DIRECTORY_READ }),
            ],
        };
        const similarityChecks: Record<UseCase, ReturnType<typeof usePermissionCheck>> = {
            mtb: usePermissionCheck({ name: PermissionName.MTB_SIMILARITY_SEARCH }),
            rd: usePermissionCheck({ name: PermissionName.RD_SIMILARITY_SEARCH }),
        };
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
            selectedMode,
            send,
            abort,
            reset,
        } = useAssistantChat();
        const careAvailable = computed(() => careEnabled && careChecks[selectedUseCase.value].every((check) => check.value));
        const similarityAvailable = computed(() => careAvailable.value && similarityChecks[selectedUseCase.value].value);
        const composer = ref<InstanceType<typeof AssistantComposer>>();
        const modes: { value: AssistantMode; label: string }[] = [
            { value: 'research', label: 'Forschung' },
            { value: 'care', label: 'Versorgung' },
        ];

        watch(availableUseCases, (items) => {
            const [first] = items;

            if (first && !items.includes(selectedUseCase.value)) {
                selectedUseCase.value = first;
            }
        }, { immediate: true });
        watch(careAvailable, (available) => {
            if (!available) {
                selectedMode.value = 'research';
            }
        }, { immediate: true });
        watch([selectedUseCase, selectedMode], () => reset());

        const ask = (text: string) => {
            if (availableUseCases.value.includes(selectedUseCase.value)) {
                send(text);
            }
        };
        // A care template goes into the composer instead of being sent.
        const draft = async (text: string) => {
            if (availableUseCases.value.includes(selectedUseCase.value)) {
                await composer.value?.fill(text);
            }
        };

        return {
            abort,
            ask,
            availableUseCases,
            busy,
            careAvailable,
            composer,
            draft,
            modes,
            selectedMode,
            conversationId,
            messages,
            reset,
            selectedUseCase,
            similarityAvailable,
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

        <AssistantNotice :mode="selectedMode" />

        <div
            v-if="availableUseCases.length > 0"
            class="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2"
        >
            <div
                class="flex flex-wrap items-center gap-2"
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
            <div
                v-if="careAvailable"
                class="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Zweck"
            >
                <span
                    class="me-1 text-sm text-fg-muted"
                    aria-hidden="true"
                >Zweck</span>
                <VCButton
                    v-for="item in modes"
                    :key="item.value"
                    type="button"
                    size="sm"
                    :color="item.value === 'care' ? 'warning' : 'neutral'"
                    :variant="selectedMode === item.value ? 'solid' : 'soft'"
                    :aria-pressed="selectedMode === item.value"
                    @click="selectedMode = item.value"
                >
                    {{ item.label }}
                </VCButton>
            </div>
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
            :mode="selectedMode"
            :conversation-id="conversationId"
            :busy="busy"
            :disabled="availableUseCases.length === 0"
            :similarity="similarityAvailable"
            @ask="ask"
            @draft="draft"
        />
        <AssistantComposer
            ref="composer"
            :busy="busy"
            :disabled="availableUseCases.length === 0"
            @submit="ask"
            @abort="abort"
            @reset="reset"
        />
    </div>
</template>
