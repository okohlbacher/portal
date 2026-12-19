<script lang="ts">
import {
    type PropType,
    computed,
    defineComponent,
} from 'vue';
import AssistantAnswerSegments from './AssistantAnswerSegments';

type InlineSegment = {
    text: string;
    bold: boolean;
    unverified: boolean;
};

type AnswerBlock = {
    type: 'paragraph';
    segments: InlineSegment[];
} | {
    type: 'list';
    items: InlineSegment[][];
};

function escapeRegExp(value: string) {
    // RegExp.escape needs Safari 18.2 / Firefox 134 and the build adds no polyfill.
    // eslint-disable-next-line unicorn/prefer-regexp-escape
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSegments(text: string, unverifiedNumbers: string[]) {
    const numbers = [...new Set(unverifiedNumbers.filter(Boolean))].sort((a, b) => b.length - a.length);
    const numberPattern = numbers.length > 0 ? new RegExp(`(?<![\\w.,:/])(?<![A-Za-z]-)(${numbers.map(escapeRegExp).join('|')})(?!\\w|[.,]\\d)`, 'g') : undefined;
    const numberSet = new Set(numbers);
    const segments: InlineSegment[] = [];
    let bold = false;

    for (const part of text.split(/(\*\*)/)) {
        if (part === '**') {
            bold = !bold;

            continue;
        }

        if (!part) {
            continue;
        }

        const pieces = numberPattern ? part.split(numberPattern) : [part];

        for (const piece of pieces) {
            if (piece) {
                segments.push({
                    text: piece,
                    bold,
                    unverified: numberSet.has(piece),
                });
            }
        }
    }

    return segments;
}

function parseBlocks(text: string, unverifiedNumbers: string[]): AnswerBlock[] {
    const blocks: AnswerBlock[] = [];
    let paragraphLines: string[] = [];
    let listItems: InlineSegment[][] = [];

    const flushParagraph = () => {
        if (!(paragraphLines.length > 0)) {
            return;
        }

        blocks.push({
            type: 'paragraph',
            segments: splitSegments(paragraphLines.join('\n'), unverifiedNumbers),
        });
        paragraphLines = [];
    };
    const flushList = () => {
        if (!(listItems.length > 0)) {
            return;
        }

        blocks.push({
            type: 'list',
            items: listItems,
        });
        listItems = [];
    };

    for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
        if (!line.trim()) {
            flushParagraph();
            flushList();

            continue;
        }

        if (line.trimStart().startsWith('- ')) {
            flushParagraph();
            listItems.push(splitSegments(line.trimStart().slice(2), unverifiedNumbers));
        } else {
            flushList();
            paragraphLines.push(line);
        }
    }

    flushParagraph();
    flushList();

    return blocks;
}

export default defineComponent({
    components: { AssistantAnswerSegments },
    props: {
        text: {
            type: String,
            default: '',
        },
        unverifiedNumbers: {
            type: Array as PropType<string[]>,
            default: () => [],
        },
        model: {
            type: String,
            default: undefined,
        },
        durationMs: {
            type: Number,
            default: undefined,
        },
    },
    setup(props) {
        const blocks = computed(() => parseBlocks(props.text, props.unverifiedNumbers));
        const unverifiedList = computed(() => [...new Set(props.unverifiedNumbers.filter(Boolean))].join('; '));
        const duration = computed(() => {
            if (props.durationMs === undefined) {
                return '';
            }

            if (props.durationMs < 1000) {
                return `${props.durationMs} ms`;
            }

            return `${(props.durationMs / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s`;
        });

        return {
            blocks,
            duration,
            unverifiedList,
        };
    },
});
</script>
<template>
    <div>
        <template
            v-for="(block, blockIndex) in blocks"
            :key="blockIndex"
        >
            <p
                v-if="block.type === 'paragraph'"
                class="mb-2 whitespace-pre-line last:mb-0"
            >
                <AssistantAnswerSegments :segments="block.segments" />
            </p>
            <ul
                v-else
                class="mb-2 list-disc ps-5 last:mb-0"
            >
                <li
                    v-for="(item, itemIndex) in block.items"
                    :key="itemIndex"
                >
                    <AssistantAnswerSegments :segments="item" />
                </li>
            </ul>
        </template>
        <p
            v-if="unverifiedList"
            class="mb-0 mt-2 text-xs"
        >
            Markierte Zahlen wurden nicht in den Abfrageergebnissen gefunden: {{ unverifiedList }}
        </p>
        <p
            v-if="model || duration"
            class="mb-0 mt-2 text-xs text-fg-muted"
        >
            <span v-if="model">{{ model }}</span>
            <span v-if="model && duration"> · </span>
            <span v-if="duration">{{ duration }}</span>
        </p>
    </div>
</template>
