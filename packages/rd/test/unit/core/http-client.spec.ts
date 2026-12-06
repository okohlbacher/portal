import { describe, expect, it } from 'vitest';
import patient from '@similarity-fixtures/rd-index-patient.json';
import { createModuleClient } from '../../utils';

describe('RD similarity transport', () => {
    it('uses the RD similarity endpoints and encodes patient and metric identifiers', async () => {
        const { client, moduleClient } = createModuleClient();

        await moduleClient.similarity.getConfig();
        await moduleClient.similarity.getIndexPatient('a/b', 'metric/name');
        await moduleClient.similarity.search({
            contract: 'v0.2',
            useCase: 'RD',
            indexPatientId: patient.patientId,
            metric: patient.metric,
            parameters: {},
        });
        expect(client.requests.map((request) => request.url.replace('http://fake.test/', ''))).toEqual([
            'rd/similarity/config',
            'rd/similarity/patients/a%2Fb?metric=metric%2Fname',
            'rd/similarity/searches',
        ]);
        expect(client.requests.map((request) => request.method)).toEqual(['GET', 'GET', 'POST']);
    });
});
