import {
    Fragment,
    type PropType,
    defineComponent,
    h,
} from 'vue';

type InlineSegment = {
    text: string;
    bold: boolean;
    unverified: boolean;
};

export default defineComponent({
    name: 'AssistantAnswerSegments',
    props: {
        segments: {
            type: Array as PropType<InlineSegment[]>,
            required: true,
        },
    },
    setup(props) {
        return () => props.segments.map((segment, index) => {
            const content = segment.bold ? h('strong', segment.text) : segment.text;

            if (segment.unverified) {
                return h('mark', {
                    key: index,
                    title: 'Diese Angabe kommt in den abgerufenen Daten nicht vor.',
                }, [content, h('span', { class: 'sr-only' }, ' (nicht in den abgerufenen Daten gefunden)')]);
            }

            return h(Fragment, { key: index }, [content]);
        });
    },
});
