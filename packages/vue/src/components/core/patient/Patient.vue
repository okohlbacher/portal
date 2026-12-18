<script lang="ts">
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { Patient } from '@dnpm-dip/http-kit';
import DFact from '../../utility/DFact.vue';
import DCodingText from '../coding/DCodingText';
import { formatAge, formatDate } from '../../../utils/format';

export default defineComponent({
    components: { DCodingText, DFact },
    props: {
        entity: {
            type: Object as PropType<Patient>,
            required: true,
        },
    },
    setup() {
        return { formatAge, formatDate };
    },
});
</script>
<template>
    <div>
        <h2 class="section-label mb-2">
            Stammdaten
        </h2>
        <div class="entity-card">
            <div class="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                <DFact
                    label="Geschlecht"
                    icon="fa6-solid:user"
                >
                    <DCodingText :entity="entity.gender" />
                </DFact>
                <DFact
                    :label="/^\d{4}-\d{2}$/.test(entity.birthDate) ? 'Geburtsmonat' : 'Geburtsdatum'"
                    icon="fa6-solid:cake-candles"
                >
                    {{ formatDate(entity.birthDate) }}
                </DFact>
                <DFact
                    v-if="entity.age"
                    label="Alter"
                    icon="fa6-solid:hourglass-half"
                >
                    {{ formatAge(entity.age) }}
                </DFact>
                <DFact
                    v-if="entity.dateOfDeath"
                    label="Todestag"
                    icon="fa6-solid:skull"
                >
                    {{ formatDate(entity.dateOfDeath) }}
                </DFact>
                <DFact
                    v-if="entity.managingSite"
                    label="Standort"
                    icon="fa6-solid:hospital"
                >
                    <DCodingText :entity="entity.managingSite" />
                </DFact>
                <DFact
                    v-if="entity.vitalStatus"
                    label="Vitalstatus"
                    icon="fa6-solid:heart-pulse"
                >
                    <DCodingText :entity="entity.vitalStatus" />
                </DFact>
                <DFact
                    v-if="entity.healthInsurance"
                    label="Krankenversicherung"
                    icon="fa6-solid:id-card"
                >
                    <DCodingText :entity="entity.healthInsurance.type" />
                </DFact>
                <DFact
                    v-if="entity.address"
                    label="Adresse"
                    icon="fa6-solid:location-dot"
                >
                    {{ entity.address.municipalityCode }}
                </DFact>
            </div>
        </div>
    </div>
</template>
