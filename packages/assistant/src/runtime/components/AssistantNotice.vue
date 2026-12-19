<script lang="ts">
import { VCAlert } from '@vuecs/elements';
import { defineComponent } from 'vue';

export default defineComponent({ components: { VCAlert } });
</script>
<template>
    <VCAlert
        color="info"
        variant="soft"
        size="sm"
        class="mb-3"
    >
        Antworten werden von einem KI-Modell erzeugt und können Fehler enthalten. Abfragen und Zahlen stammen aus DIP –
        prüfen Sie sie über „Im Abfragebereich öffnen“. Keine Empfehlungen zu einzelnen Patienten.
    </VCAlert>
</template>
