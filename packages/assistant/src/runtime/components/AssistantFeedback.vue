<script lang="ts">
import { injectStore } from '@authup/client-web-kit';
import { useToast } from '@dnpm-dip/vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import {
    defineComponent,
    ref,
} from 'vue';
import { AssistantRoute } from '../shared/constants';
import type { IFeedbackRequest } from '../shared/types';

export default defineComponent({
    components: {
        VCButton,
        VCIcon,
    },
    props: {
        conversationId: {
            type: String,
            required: true,
        },
        turn: {
            type: Number,
            required: true,
        },
    },
    setup(props) {
        const store = injectStore();
        const toast = useToast();
        const rating = ref<'up' | 'down'>();
        const busy = ref(false);

        const submit = async (value: 'up' | 'down') => {
            if (busy.value || rating.value) {
                return;
            }

            busy.value = true;

            const request: IFeedbackRequest = {
                conversationId: props.conversationId,
                turn: props.turn,
                rating: value,
            };

            try {
                const response = await fetch(AssistantRoute.FEEDBACK, {
                    method: 'POST',
                    headers: {
                        authorization: `Bearer ${store.accessToken}`,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify(request),
                });

                if (!response.ok) {
                    throw new Error('Feedback request failed');
                }

                rating.value = value;
                toast.show('Vielen Dank für Ihr Feedback.', { variant: 'success' });
            } catch {
                toast.show('Ihr Feedback konnte nicht gesendet werden. Bitte versuchen Sie es erneut.', { variant: 'danger' });
            } finally {
                busy.value = false;
            }
        };

        return {
            busy,
            rating,
            submit,
        };
    },
});
</script>
<template>
    <div class="mt-3 flex items-center gap-1 border-t border-border pt-2">
        <span class="me-1 text-xs text-fg-muted">War diese Antwort hilfreich?</span>
        <VCButton
            type="button"
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="busy || Boolean(rating)"
            :aria-pressed="rating === 'up'"
            aria-label="Hilfreich"
            title="Hilfreich"
            @click="submit('up')"
        >
            <VCIcon name="fa6-solid:thumbs-up" />
        </VCButton>
        <VCButton
            type="button"
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="busy || Boolean(rating)"
            :aria-pressed="rating === 'down'"
            aria-label="Nicht hilfreich"
            title="Nicht hilfreich"
            @click="submit('down')"
        >
            <VCIcon name="fa6-solid:thumbs-down" />
        </VCButton>
    </div>
</template>
