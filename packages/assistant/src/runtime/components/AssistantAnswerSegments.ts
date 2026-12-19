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
                    title: 'Diese Zahl kommt in keinem Abfrageergebnis vor.',
                }, [content, h('span', { class: 'sr-only' }, ' (nicht in den Abfrageergebnissen gefunden)')]);
            }

            return h(Fragment, { key: index }, [content]);
        });
    },
});
