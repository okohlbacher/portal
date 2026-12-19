<script lang="ts">
import { VCAlert } from '@vuecs/elements';
import { type PropType, defineComponent } from 'vue';
import type { AssistantMode } from '../shared/types';

export default defineComponent({
    components: { VCAlert },
    props: {
        mode: {
            type: String as PropType<AssistantMode>,
            default: 'research',
        },
    },
});
</script>
<template>
    <VCAlert
        v-if="mode === 'care'"
        color="warning"
        variant="soft"
        size="sm"
        class="mb-3"
    >
        Zweck: Versorgung · protokolliert. Der Assistent liest einzelne Patientenakten dieses Standorts mit Ihren
        Berechtigungen; jeder Zugriff wird mit Ihrer Kennung protokolliert. Nutzen Sie ihn nur für Patienten, die Sie
        behandeln. Antworten werden von einem KI-Modell erzeugt und können Fehler enthalten; sie ersetzen weder die
        Akte noch den Beschluss des Boards.
    </VCAlert>
    <VCAlert
        v-else
        color="info"
        variant="soft"
        size="sm"
        class="mb-3"
    >
        Antworten werden von einem KI-Modell erzeugt und können Fehler enthalten. Abfragen und Zahlen stammen aus DIP –
        prüfen Sie sie über „Im Abfragebereich öffnen“. Keine Empfehlungen zu einzelnen Patienten.
    </VCAlert>
</template>
