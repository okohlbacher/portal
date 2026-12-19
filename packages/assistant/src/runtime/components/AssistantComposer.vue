<script lang="ts">
import { VCButton } from '@vuecs/button';
import { VCFormTextarea } from '@vuecs/forms';
import { VCIcon } from '@vuecs/icon';
import {
    defineComponent,
    nextTick,
    ref,
} from 'vue';
import { MESSAGE_MAX_LENGTH } from '../shared/constants';

export default defineComponent({
    components: {
        VCButton,
        VCFormTextarea,
        VCIcon,
    },
    props: {
        busy: {
            type: Boolean,
            default: false,
        },
        disabled: {
            type: Boolean,
            default: false,
        },
    },
    emits: ['submit', 'abort', 'reset'],
    setup(props, { emit }) {
        const text = ref('');
        const form = ref<HTMLFormElement>();
        const submit = () => {
            const value = text.value.trim();

            if (!value || props.busy || props.disabled) {
                return;
            }

            emit('submit', value);
            text.value = '';
        };
        const handleAction = () => {
            emit('abort');
        };
        // Puts a template into the textarea, focused, with its gap "…" selected so that typing replaces it.
        const fill = async (value: string) => {
            text.value = value;
            await nextTick();

            const textarea = form.value?.querySelector('textarea');
            const gap = value.indexOf('…');

            textarea?.focus();

            if (gap !== -1) {
                textarea?.setSelectionRange(gap, gap + 1);
            }
        };

        return {
            MESSAGE_MAX_LENGTH,
            fill,
            form,
            handleAction,
            submit,
            text,
        };
    },
});
</script>
<template>
    <form
        ref="form"
        class="sticky bottom-0 z-10 mt-4 border-t border-border bg-bg/85 py-3 backdrop-blur"
        @submit.prevent="submit"
    >
        <VCFormTextarea
            v-model="text"
            :maxlength="MESSAGE_MAX_LENGTH"
            :disabled="disabled"
            rows="3"
            aria-label="Ihre Frage an den Assistenten"
            placeholder="Stellen Sie eine Frage an die Daten dieses Standorts …"
            @keydown.enter.exact.prevent="submit"
        />
        <div class="mt-2 flex flex-wrap items-center justify-end gap-2">
            <VCButton
                type="button"
                size="sm"
                color="neutral"
                variant="soft"
                @click="$emit('reset')"
            >
                <VCIcon name="fa6-solid:comments" />
                Neues Gespräch
            </VCButton>
            <VCButton
                v-if="busy"
                type="button"
                size="sm"
                color="error"
                @click="handleAction"
            >
                <VCIcon name="fa6-solid:stop" />
                Abbrechen
            </VCButton>
            <VCButton
                v-else
                type="submit"
                size="sm"
                color="primary"
                :disabled="disabled || !text.trim()"
            >
                <VCIcon name="fa6-solid:paper-plane" />
                Senden
            </VCButton>
        </div>
    </form>
</template>
