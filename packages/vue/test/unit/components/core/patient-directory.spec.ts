import type { PatientDirectoryEntry, QueryBase, QueryPatientDirectory } from '@dnpm-dip/http-kit';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import type { FakeHandlerMap } from '@dnpm-dip/http-kit/testing';
import { flushPromises } from '@vue/test-utils';
import { renderToString } from '@vue/server-renderer';
import { VCPlaceholder } from '@vuecs/placeholder';
import { VCPagination } from '@vuecs/pagination';
import { VCIcon } from '@vuecs/icon';
import {
    createSSRApp,
    defineComponent,
    h,
    nextTick,
    ref,
} from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { DPatientDirectory, DPatientDirectoryRow, usePatientDirectoryStore } from '../../../../src';
import { mountComponent } from '../../../../src/testing';

const patient: PatientDirectoryEntry = {
    id: 'PSN/Case ? A',
    age: { value: 54, unit: 'Years' },
    gender: { code: 'female', display: 'Weiblich' },
    vitalStatus: { code: 'alive', display: 'Lebend' },
    managingSite: { code: 'UKT' },
    mainDiagnosis: { code: 'C34.1', display: 'Bösartige Neubildung: Oberlappen (-Bronchus)' },
    lastBoardDecision: '2026-11-03',
};
const session = (id = 'query-1'): QueryBase => ({
    id,
    submittedAt: new Date().toISOString(),
    querier: 'tester',
    mode: { code: 'local' },
    expiresAfter: 600,
    lastUpdate: new Date().toISOString(),
    peers: [],
});
const cleanups: (() => void)[] = [];

async function setup(options: {
    path?: string,
    handlers?: FakeHandlerMap,
    allowed?: boolean,
    actions?: boolean,
    useCase?: string
} = {}) {
    const uc = options.useCase ?? 'mtb';
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            {
                path: `/${uc}/patients`,
                name: 'directory',
                component: { render: () => null },
            },
            {
                path: '/:pathMatch(.*)*',
                name: 'other',
                component: { render: () => null },
            },
        ],
    });

    await router.push(options.path ?? `/${uc}/patients`);

    let creates = 0;
    const permission = ref(options.allowed ?? true);
    const Subject = defineComponent({
        setup() {
            return () => h(DPatientDirectory, { useCase: uc, hasPermission: permission.value }, options.actions ? { actions: (scope: { match: PatientDirectoryEntry, returnTo: string }) => h('a', { class: 'extra-action', href: scope.returnTo }, scope.match.id) } : {});
        },
    });
    const mounted = mountComponent(Subject, {}, {
        [`POST /${uc}/queries`]: () => session(`query-${++creates}`),
        [`GET /${uc}/queries/:id`]: (req) => session(req.params.id),
        [`GET /${uc}/queries/:id/patient-directory`]: () => ({ entries: [patient], size: 1284 }),
        [`POST /${uc}/queries/:id/patient-directory:lookup`]: () => ({ entries: [patient], size: 1 }),
        ...options.handlers,
    }, {
        onApp: (app) => {
            app.use(router);
        },
    });

    document.body.append(mounted.wrapper.element);
    cleanups.push(() => {
        usePatientDirectoryStore(mounted.pinia).reset();
        mounted.wrapper.unmount();
        mounted.wrapper.element.remove();
    });

    return {
        ...mounted,
        router,
        permission,
    };
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
    window.localStorage.clear();
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: true, media: query } as MediaQueryList));
});
afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    window.localStorage.clear();
});

function listRequests(client: { requests: { url: string }[] }) {
    return client.requests.filter((req) => /\/patient-directory\?/.test(req.url)).map((req) => Object.fromEntries(new URL(req.url).searchParams));
}

describe('patient directory', () => {
    it('renders skeletons without acquiring or tracking a session on the server', async () => {
        const {
            wrapper,
            client,
            pinia,
        } = await setup({ allowed: false });
        const app = createSSRApp(DPatientDirectory, { useCase: 'mtb' });

        Object.assign(app._context.provides, wrapper.vm.$.appContext.provides);
        app.component('VCIcon', () => null);

        const html = await renderToString(app);

        await flushPromises();
        expect(html).toContain('Patienten werden geladen');
        expect(html).toContain('aria-busy="true"');
        expect(client.requests).toHaveLength(0);
        expect(usePatientDirectoryStore(pinia).sessions).toEqual({});
    });

    it('keeps list semantics and wraps pagination with more than ten pages', async () => {
        const { wrapper } = await setup();

        await flushPromises();

        const nav = wrapper.get('nav[aria-label="Seiten der eigenen Fälle"]');
        const list = nav.get('ul');

        expect(list.classes()).toContain('flex-wrap');
        expect(list.findAll('li').length).toBeGreaterThan(0);
        expect(nav.findAll('li').every((item) => item.element.parentElement === list.element)).toBe(true);
    });

    it('does not request a list when the global route switches to another page', async () => {
        const { router, client } = await setup({ path: '/mtb/patients?page=2&sort=-id' });

        await flushPromises();

        const count = client.requests.length;

        await router.push('/mtb/query/record');
        await flushPromises();
        expect(client.requests).toHaveLength(count);
    });

    it('continues loading on case-insensitive directory routes with a trailing slash', async () => {
        const { router, client } = await setup();

        await flushPromises();
        await router.push('/MTB/patients/?page=2&sort=-id');
        await flushPromises();
        expect(new URL(client.requests.at(-1)!.url).searchParams.get('offset')).toBe('25');
    });

    it('shows five skeleton rows on entry and keeps lookup enabled while the session loads', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryBase>();
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries': () => promise } });

        expect(wrapper.find('[role="table"]').attributes('aria-busy')).toBe('true');
        expect(wrapper.findAllComponents(VCPlaceholder)).toHaveLength(5);
        expect(wrapper.find('input').attributes('disabled')).toBeUndefined();
        await flushPromises();
        complete(session());
        await flushPromises();
        expect(wrapper.text()).toContain('1.284 Fälle insgesamt');
        expect(wrapper.text()).toContain(patient.id);
        expect(wrapper.find('[role="table"]').attributes('aria-busy')).toBe('false');
    });

    it.each([true, false])('focuses the field when the lookup panel first appears after permission resolves (%s)', async (wide) => {
        vi.mocked(window.matchMedia).mockReturnValue({ matches: wide } as MediaQueryList);

        const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');
        const { permission } = await setup({ allowed: false });

        expect(focus).not.toHaveBeenCalled();
        permission.value = true;
        await flushPromises();
        expect(focus).toHaveBeenCalledTimes(wide ? 1 : 0);
        permission.value = false;
        await nextTick();
        permission.value = true;
        await flushPromises();
        expect(focus).toHaveBeenCalledTimes(wide ? 1 : 0);
    });

    it.each([true, false])('focuses the input on entry only from md (%s)', async (wide) => {
        vi.mocked(window.matchMedia).mockReturnValue({ matches: wide } as MediaQueryList);

        const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');
        const { wrapper } = await setup();

        expect(focus).toHaveBeenCalledTimes(wide ? 1 : 0);

        const input = wrapper.get('input');

        expect(input.attributes()).toMatchObject({
            maxlength: '256',
            autocomplete: 'off',
            autocapitalize: 'off',
            spellcheck: 'false',
        });
        expect(wrapper.get('form').attributes('role')).toBe('search');
        expect(wrapper.get('form').attributes('action')).toBeUndefined();
        expect(input.attributes('id')).toBe('patient-directory-mtb');
        expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'));
        expect(wrapper.get('label').text()).toBe('Kurzkennung oder Pseudonym');
        expect(input.attributes('placeholder')).toBe('Kurzkennung oder Pseudonym');
        expect(wrapper.get('h2').text()).toBe('Patient über Kurzkennung oder Pseudonym finden');
        expect(wrapper.find(`#${input.attributes('aria-describedby')}`).exists()).toBe(true);
    });

    it.each(['mtb', 'rd'])('renders the same demographic columns and the actions slot for %s', async (useCase) => {
        const { wrapper } = await setup({ useCase, actions: true });

        await flushPromises();
        expect(wrapper.text()).toContain('Weiblich');
        expect(wrapper.text()).toContain('Lebend');
        expect(wrapper.find('[role="table"]').attributes('aria-label')).toBe('Patienten des Standorts');
        expect(wrapper.find('.extra-action').attributes('href')).toBe(`/${useCase}/patients?page=1&sort=-lastBoardDecision&days=all${useCase === 'rd' ? '&unsolved=1' : ''}`);
        expect(wrapper.find('.extra-action').text()).toBe(patient.id);

        const headers = wrapper.findAll('[role="columnheader"]');

        expect(headers[4]!.text()).toBe(useCase === 'rd' ? 'Diagnose' : 'Hauptdiagnose');
        expect(headers[5]!.text()).toBe('Letzter Beschluss');
        expect(wrapper.get(`#patient-directory-${  useCase  }-hint`).text()).toBe('Die Kurzkennung (6 Zeichen, siehe Liste) oder das Pseudonym, das der Standort an DNPM:DIP übermittelt: vollständig oder mindestens seine ersten 8 Zeichen. Die Suche umfasst alle Patienten, unabhängig von den Filtern der Liste. Nicht Name oder Patientennummer der Klinik. Groß- und Kleinschreibung spielen keine Rolle.');
    });

    it.each([
        ['C34.1', 'Bösartige Neubildung: Oberlappen (-Bronchus)', '2026-11-03', '03.11.2026'],
        ['ORPHA:558', 'Marfan syndrome', '2026-10-21', '21.10.2026'],
        ['C34.1', undefined, undefined, undefined],
        [undefined, undefined, undefined, undefined],
    ])('renders full diagnosis and calendar date with accessible empty values (%s, %s)', async (code, display, date, formatted) => {
        const { wrapper } = await setup({
            handlers: {
                'GET /mtb/queries/:id/patient-directory': () => ({
                    entries: [{
                        ...patient,
                        mainDiagnosis: code ? { code, display } : undefined,
                        lastBoardDecision: date,
                    }],
                    size: 1,
                }),
            },
        });

        await flushPromises();

        const row = wrapper.findComponent(DPatientDirectoryRow);
        const cells = row.findAll('[role="cell"]');
        const diagnosis = [code, display].filter(Boolean).join(' ');

        expect(cells).toHaveLength(7);
        expect(cells[4]!.attributes('title')).toBe(diagnosis);
        expect(cells[4]!.attributes('aria-label')).toBe(diagnosis || 'keine Diagnose');

        if (code) {
            expect(cells[4]!.get('.font-mono').text()).toBe(code);
            expect(cells[4]!.get('.text-fg-muted').text()).toBe(display ?? '');
        } else {
            expect(cells[4]!.get('[aria-hidden="true"]').text()).toBe('–');
            expect(cells[4]!.get('.sr-only').text()).toBe('keine Diagnose');
        }

        if (formatted) {
            expect(cells[5]!.text()).toBe(formatted);
        } else {
            expect(cells[5]!.get('[aria-hidden="true"]').text()).toBe('–');
            expect(cells[5]!.get('.sr-only').text()).toBe('kein Beschluss');
        }

        const summary = row.findAll('p')[1]!;

        expect(summary.attributes('aria-hidden')).toBe('true');
        expect(summary.attributes('title')).toBe([formatted ? `Beschluss ${formatted}` : 'kein Beschluss', diagnosis].filter(Boolean).join(' · '));
    });

    it.each(['Pacific/Honolulu', 'Pacific/Kiritimati'])('keeps the calendar day in %s', async (zone) => {
        vi.stubEnv('TZ', zone);

        const { wrapper } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': () => ({ entries: [{ ...patient, lastBoardDecision: '2026-01-01' }], size: 1 }) } });

        await flushPromises();
        expect(wrapper.findComponent(DPatientDirectoryRow).findAll('[role="cell"]')[5]!.text()).toBe('01.01.2026');
    });

    it('submits only trimmed input, focuses the hit action and removes the hit on any edit', async () => {
        const {
            wrapper,
            client,
            router,
        } = await setup({ actions: true });

        await flushPromises();

        const url = router.currentRoute.value.fullPath;
        const input = wrapper.get('input');
        const submit = wrapper.get('button[type="submit"]');

        expect(submit.attributes('disabled')).toBeDefined();
        await input.setValue('  PSN/Case ? A  ');
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(0);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(client.requests.find((req) => req.url.includes(':lookup'))?.body).toEqual({ id: patient.id });
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('1 Treffer');
        expect(document.activeElement?.textContent).toContain('Patient öffnen');
        expect(wrapper.findAll('.extra-action')).toHaveLength(2);
        expect(router.currentRoute.value.fullPath).toBe(url);
        await input.setValue('changed');
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('');
        expect(wrapper.findAll('.extra-action')).toHaveLength(1);
        expect(wrapper.text()).not.toContain('Treffer');
    });

    it.each([
        ['psn/case ? a', [patient], 1, true],
        ['PSN/Case ', [patient], 1, false],
        ['short', [{ ...patient, id: 'SHORT' }], 1, true],
        ['PSN/Case', [patient, { ...patient, id: 'PSN/Case ? B' }, { ...patient, id: 'PSN/Case ? C' }], 3, false],
        ['PSN/Case', Array.from({ length: 10 }, (_, n) => ({ ...patient, id: `PSN/Case-${9 - n}` })), 14, false],
    ] as const)('renders ordered hits and focuses safely for %s (%s)', async (input, entries, size, full) => {
        const {
            wrapper,
            router,
            client,
        } = await setup({
            actions: true,
            handlers: {
                'POST /mtb/queries/:id/patient-directory:lookup': () => ({
                    entries,
                    size,
                    limit: 10,
                }),
            },
        });

        await flushPromises();
        await wrapper.get('input').setValue(input);
        expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined();
        await wrapper.get('form').trigger('submit');
        await flushPromises();

        const table = wrapper.get('[role="table"][aria-label="Treffer"]');
        const rows = table.findAll('[role="rowgroup"]')[1]!.findAll('[role="row"]');
        const heading = wrapper.findAll('h2').find((item) => item.text().startsWith('Treffer'))!;

        expect(rows.map((row) => row.findAll('[role="cell"]')[0]!.text())).toEqual(entries.map((entry) => entry.id));
        expect(table.findAll('[role="columnheader"]')).toHaveLength(7);
        expect(table.findAll('button')).toHaveLength(0);
        expect(heading.text()).toBe(size > 10 ? 'Treffer (mehr als 10)' : `Treffer (${entries.length})`);
        // The count is announced once: by the live region when focus goes to the hit, otherwise by the focused heading.
        expect(wrapper.find('[aria-live="polite"]').text()).toBe(full ? `${entries.length} Treffer` : '');
        expect(document.activeElement).toBe(full ? rows[0]!.get('a').element : heading.element);
        expect(heading.attributes('tabindex')).toBe('-1');
        expect(router.currentRoute.value.fullPath).toBe('/mtb/patients?page=1&sort=-lastBoardDecision&days=all');
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(1);

        if (size > 10) {
            expect(wrapper.text()).toContain('Die ersten 10 werden angezeigt; weitere Zeichen grenzen die Suche ein.');
        }

        const controls = wrapper.findAll('input, button, a');

        expect(controls[0]!.element.tagName).toBe('INPUT');
        expect(controls[1]!.attributes('aria-label')).toBe('Eingabe löschen');
        expect(controls[2]!.text()).toBe('Suchen');
        expect(controls[3]!.text()).toContain('Patient öffnen');
        expect(controls[4]!.classes()).toContain('extra-action');
        await wrapper.get('input').setValue(`${input}x`);
        expect(wrapper.find('[aria-label="Treffer"]').exists()).toBe(false);
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('');
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(1);
    });

    it.each(['unknown', 'unknown-long', 'abcd', 'abcdef'])('uses the neutral miss text and selects the field for %s', async (value) => {
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => ({ entries: [], size: 0 }) } });

        await flushPromises();
        await wrapper.get('input').setValue(value);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('Kein Patient mit dieser Kurzkennung oder diesem Pseudonym im Suchmodul dieses Standorts.');
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('Kein Treffer');
        expect(wrapper.text().includes('Für eine Suche nach dem Anfang eines Pseudonyms sind mindestens 8 Zeichen nötig.')).toBe(value.length < 8 && value.length !== 6);

        const field = wrapper.get('input').element as HTMLInputElement;

        expect(document.activeElement).toBe(field);
        expect(field.selectionStart).toBe(0);
        expect(field.selectionEnd).toBe(value.length);
        await wrapper.get('[aria-label="Eingabe löschen"]').trigger('click');
        expect(field.value).toBe('');
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('');
        expect(wrapper.text()).not.toContain('Kein Patient mit diesem Pseudonym');
    });

    it('trims line breaks on paste and reports input longer than 256 characters', async () => {
        const { wrapper, client } = await setup();

        await flushPromises();
        await wrapper.get('input').trigger('paste', { clipboardData: { getData: () => '\n  Exact-Case\n' } });
        expect((wrapper.get('input').element as HTMLInputElement).value).toBe('Exact-Case');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(client.requests.find((req) => req.url.includes(':lookup'))?.body).toEqual({ id: 'Exact-Case' });
        await wrapper.get('[aria-label="Eingabe löschen"]').trigger('click');
        await wrapper.get('input').trigger('paste', { clipboardData: { getData: () => 'x'.repeat(257) } });
        expect(wrapper.text()).toContain('Ein Pseudonym hat höchstens 256 Zeichen.');
        expect((wrapper.get('input').element as HTMLInputElement).value).toHaveLength(256);
    });

    it('disables the running search and discards a late result when the field changes', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryPatientDirectory>();
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => promise } });

        await flushPromises();
        await wrapper.get('input').setValue('old');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.get('button[type="submit"]').text()).toBe('Suchen …');
        expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined();
        await wrapper.get('input').setValue('new');
        complete({ entries: [patient], size: 1 });
        await flushPromises();
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('');
        expect(wrapper.text()).not.toContain('Treffer');
    });

    it('shows no permission without making any requests', async () => {
        const { wrapper, client } = await setup({ allowed: false });

        await flushPromises();
        expect(wrapper.text()).toContain('Keine Berechtigung für „Eigene Fälle“');
        expect(wrapper.text()).toContain('MTB: Privilegierte Rechte Such-Modul');
        expect(wrapper.find('form').exists()).toBe(false);
        expect(client.requests).toHaveLength(0);
    });

    it('shows the empty module state when session creation returns 404', async () => {
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries': () => fakeResponse(404, {}) } });

        await flushPromises();
        expect(wrapper.text()).toContain('Keine Patienten im Suchmodul');
        expect(wrapper.text()).toContain('Patienten erscheinen hier, sobald ihre Daten im Suchmodul dieses Standorts vorliegen.');
        expect(wrapper.find('form').exists()).toBe(false);
    });

    it.each(['POST /mtb/queries', 'GET /mtb/queries/:id/patient-directory', 'POST /mtb/queries/:id/patient-directory:lookup'])('shows permission denial for a backend 403 from %s', async (route) => {
        const { wrapper } = await setup({ handlers: { [route]: () => fakeResponse(403, {}) } });

        await flushPromises();

        if (route.includes(':lookup')) {
            await wrapper.get('input').setValue('psn');
            await wrapper.get('form').trigger('submit');
            await flushPromises();
        }

        expect(wrapper.text()).toContain('Keine Berechtigung für „Eigene Fälle“');
        expect(wrapper.find('form').exists()).toBe(false);
    });

    it('keeps earlier rows after a list failure and retries', async () => {
        let fail = false;
        const { wrapper, router } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': () => fail ? fakeResponse(500, { issues: [{ details: 'backend text' }] }) : { entries: [patient], size: 1284 } } });

        await flushPromises();
        fail = true;
        await router.push('/mtb/patients?page=2&sort=id');
        await flushPromises();
        expect(wrapper.text()).toContain('Die eigenen Fälle konnten nicht geladen werden.');
        expect(wrapper.text()).toContain(patient.id);
        expect(wrapper.text()).not.toContain('backend text');
        fail = false;
        await wrapper.findAll('button').find((button) => button.text() === 'Erneut versuchen')!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).not.toContain('Die eigenen Fälle konnten nicht geladen werden.');
    });

    it('shows and retries a lookup error', async () => {
        let fail = true;
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => fail ? fakeResponse(500, {}) : { entries: [patient], size: 1 } } });

        await flushPromises();
        await wrapper.get('input').setValue('psn');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('Die Suche konnte nicht ausgeführt werden.');
        fail = false;
        await wrapper.findAll('button').find((button) => button.text() === 'Erneut versuchen')!.trigger('click');
        await flushPromises();
        // "psn" is a prefix: focus goes to the heading, which carries the count, so the live region stays silent.
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('');
        expect(wrapper.findAll('h2').some((item) => item.text() === 'Treffer (1)')).toBe(true);
    });

    it.each([
        ...['id', '-id', 'age', '-age', 'mainDiagnosis', '-mainDiagnosis', 'lastBoardDecision', '-lastBoardDecision'].map((order) => [`?page=3&sort=${order}`, '50', order]),
        ['?page=3&sort=-age', '50', '-age'],
        ['?page=3&sort=age.value', '50', '-lastBoardDecision'],
        ['?page=3&sort=-age.value', '50', '-lastBoardDecision'],
        ['?page=-2&sort=diagnosis', '0', '-lastBoardDecision'],
        ['?page=1.5&sort=id', '0', 'id'],
        ['?page=9007199254740992&sort=id', '0', 'id'],
        ['?page=2&page=3&sort=id&sort=-id', '0', '-lastBoardDecision'],
        ['', '0', '-lastBoardDecision'],
    ])('loads allow-listed URL state %s', async (query, offset, sort) => {
        const { client } = await setup({ path: `/mtb/patients${query}` });

        await flushPromises();

        const request = client.requests.find((req) => req.url.includes('patient-directory'))!;

        expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
            offset,
            limit: '25',
            sort,
        });
    });

    it('toggles the six sort values with aria-sort and updates URL paging', async () => {
        const {
            wrapper,
            router,
            client,
        } = await setup();

        await flushPromises();

        const headers = () => wrapper.findAll('[role="columnheader"]');

        expect(headers()[0]!.attributes('aria-sort')).toBeUndefined();
        expect(headers()[5]!.attributes('aria-sort')).toBe('descending');
        expect(headers()[5]!.getComponent(VCIcon).props('name')).toBe('fa6-solid:arrow-down');

        expect(headers()[0]!.find('button').exists()).toBe(false);

        for (const [head, sort] of [[1, 'age'], [1, '-age'], [4, 'mainDiagnosis'], [4, '-mainDiagnosis'], [5, 'lastBoardDecision'], [5, '-lastBoardDecision']] as const) {
            await headers()[head]!.get('button').trigger('click');
            await flushPromises();
            expect(router.currentRoute.value.query).toEqual({
                page: '1', 
                sort, 
                days: 'all', 
            });
            expect(headers()[head]!.attributes('aria-sort')).toBe(sort.startsWith('-') ? 'descending' : 'ascending');
            expect(headers().filter((header) => header.findComponent(VCIcon).exists())).toHaveLength(1);
            expect(headers()[head]!.getComponent(VCIcon).props('name')).toBe(sort.startsWith('-') ? 'fa6-solid:arrow-down' : 'fa6-solid:arrow-up');
            expect(new URL(client.requests.at(-1)!.url).searchParams.get('sort')).toBe(sort);
        }

        wrapper.findComponent(VCPagination).vm.$emit('load', { offset: 50 });
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '3', 
            sort: '-lastBoardDecision', 
            days: 'all', 
        });
        expect(listRequests(client).at(-1)).toMatchObject({ offset: '50', limit: '25' });
    });

    it('moves focus to the table and announces the page after paging', async () => {
        const { wrapper, router } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': () => ({ entries: [patient], size: 1284 }) } });

        await flushPromises();
        wrapper.findComponent(VCPagination).vm.$emit('load', { offset: 25 });
        await flushPromises();
        await nextTick();
        expect(router.currentRoute.value.query.page).toBe('2');
        expect(document.activeElement).toBe(wrapper.get('[aria-label="Patienten des Standorts"]').element);
        expect(wrapper.findAll('[aria-live="polite"]').map((item) => item.text())).toContain('Seite 2 von 52');

        await router.push('/mtb/patients?page=3&sort=-lastBoardDecision&days=all');
        await flushPromises();
        expect(wrapper.findAll('[aria-live="polite"]').map((item) => item.text())).not.toContain('Seite 3 von 52');
    });

    it('uses one column template for hits and list, with a narrow code column', async () => {
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => ({ entries: [patient], size: 1 }) } });

        await flushPromises();
        await wrapper.get('input').setValue('PSN/Case');
        await wrapper.get('form').trigger('submit');
        await flushPromises();

        const grids = wrapper.findAll('[role="table"]').map((table) => table.classes().find((name) => name.startsWith('xl:grid-cols-')));

        expect(grids).toHaveLength(2);
        expect(grids[0]).toBe(grids[1]);
        expect(grids[0]).toContain('fit-content(21rem)');
        expect(grids[0]).not.toContain('minmax(21rem');
    });

    it('keeps rows visible and busy while another page loads', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryPatientDirectory>();
        const { wrapper, router } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': (req) => new URL(req.url).searchParams.get('offset') === '25' ? promise : { entries: [patient], size: 1284 } } });

        await flushPromises();
        expect(wrapper.text()).toContain('1.284 Fälle insgesamt');
        await router.push('/mtb/patients?page=2&sort=id&days=14');
        await flushPromises();
        expect(wrapper.text()).toContain(patient.id);
        expect(wrapper.get('[aria-live="polite"].tabular-nums').text()).toBe('');
        expect(wrapper.text()).not.toContain('1.284');
        expect(wrapper.get('[role="table"]').attributes('aria-busy')).toBe('true');
        expect(wrapper.get('[role="table"]').classes()).toContain('opacity-60');
        complete({ entries: [{ ...patient, id: 'second-page' }], size: 1284 });
        await flushPromises();
        expect(wrapper.text()).toContain('second-page');
        expect(wrapper.get('[aria-live="polite"].tabular-nums').text()).toBe('1.284 Fälle mit Beschluss seit 26.11.2026');
    });

    it('replaces a changed session before lookup and reloads and clamps the current list page', async () => {
        let changed = false;
        const {
            wrapper,
            router,
            client,
        } = await setup({
            path: '/mtb/patients?page=3&sort=-age',
            handlers: {
                'GET /mtb/queries/:id': (req) => ({ ...session(req.params.id), ...(changed && req.params.id === 'query-1' ? { criteria: {} } : {}) }),
                'GET /mtb/queries/:id/patient-directory': (req) => ({ entries: [{ ...patient, id: req.params.id === 'query-1' ? 'old-list' : 'new-list' }], size: req.params.id === 'query-1' ? 1284 : 12 }),
            },
        });

        await flushPromises();
        expect(wrapper.text()).toContain('old-list');
        changed = true;
        await wrapper.get('input').setValue('psn');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('new-list');
        expect(wrapper.text()).not.toContain('old-list');
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-age', 
            days: 'all', 
        });
        expect(client.requests.find((req) => req.url.includes(':lookup'))?.url).toContain('/query-2/');
        expect(client.requests.filter((req) => req.url.includes('/query-2/patient-directory?')).map((req) => new URL(req.url).searchParams.get('offset'))).toEqual(['50', '0']);
    });

    it('renews silently after a list session expires', async () => {
        const { wrapper } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': (req) => req.params.id === 'query-1' ? fakeResponse(404, {}) : { entries: [patient], size: 1 } } });

        await flushPromises();
        expect(wrapper.text()).toContain(patient.id);
        expect(wrapper.text()).not.toContain('konnten nicht geladen');
        expect(wrapper.get('a').attributes('href')).toContain('/query/query-2/');
    });

    it('provides encoded record href and from, and checks the session again on a normal click', async () => {
        let changed = false;
        const {
            wrapper,
            router,
            client,
        } = await setup({
            path: '/mtb/patients?page=2&sort=-id',
            handlers: { 'GET /mtb/queries/:id': (req) => ({ ...session(req.params.id), mode: { code: changed && req.params.id === 'query-1' ? 'federated' : 'local' } }) },
        });

        await flushPromises();

        const link = wrapper.findAll('a').find((anchor) => anchor.text().includes('Patient öffnen'))!;
        const href = link.attributes('href');

        expect(href).toBe(`/mtb/query/query-1/patients/${encodeURIComponent(patient.id)}?from=${encodeURIComponent('/mtb/patients?page=2&sort=-id&days=all')}`);

        const before = client.requests.length;

        await link.trigger('click', { ctrlKey: true });
        await nextTick();
        expect(client.requests).toHaveLength(before);
        changed = true;
        await link.trigger('click', { button: 0 });
        await flushPromises();
        expect(router.currentRoute.value.path).toBe(`/mtb/query/query-2/patients/${encodeURIComponent(patient.id)}`);
        expect(router.currentRoute.value.query.from).toBe('/mtb/patients?page=2&sort=-id&days=all');
    });
});

describe('patient directory filters', () => {
    it('defaults to the newest decision first without a window and writes the full filter state to the URL', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup();

        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-lastBoardDecision', 
            days: 'all', 
        });
        expect(listRequests(client)).toEqual([{
            offset: '0',
            limit: '25',
            sort: '-lastBoardDecision',
        }]);
        expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('all');
        expect(wrapper.get('select').element.closest('label')!.textContent).toContain('Beschluss in den letzten');
        expect(wrapper.get('select').findAll('option').map((option) => option.text())).toEqual(['7 Tagen', '14 Tagen', '30 Tagen', '90 Tagen', '365 Tagen', 'beliebig']);
        expect(wrapper.text()).toContain('1.284 Fälle insgesamt');
        expect(wrapper.text()).not.toContain('Fälle ohne Beschluss erscheinen');
    });

    it('requests 25 rows per page by default', async () => {
        const { router, client } = await setup();

        await flushPromises();
        expect(listRequests(client)).toEqual([{
            offset: '0',
            limit: '25',
            sort: '-lastBoardDecision',
        }]);
        await router.push('/mtb/patients?page=2&sort=-lastBoardDecision&days=all');
        await flushPromises();
        expect(listRequests(client).at(-1)).toEqual({
            offset: '25',
            limit: '25',
            sort: '-lastBoardDecision',
        });
    });

    it('shows the window from storage in the count line and its hint', async () => {
        window.localStorage.setItem('dip.directory.mtb.days', '14');

        const { wrapper, client } = await setup();

        await flushPromises();
        expect(listRequests(client)).toEqual([{
            offset: '0',
            limit: '25',
            sort: '-lastBoardDecision',
            since: '2026-11-26',
        }]);
        expect(wrapper.text()).toContain('1.284 Fälle mit Beschluss seit 26.11.2026');
        expect(wrapper.text()).toContain('Fälle ohne Beschluss erscheinen bei „beliebig“.');
    });

    it.each([
        ['', '90', '90', '2026-09-11', '90'],
        ['', 'bogus', 'all', undefined, 'all'],
        ['', null, 'all', undefined, 'all'],
        ['?days=30', '90', '30', '2026-11-10', '30'],
        ['?days=7', null, '7', '2026-12-03', '7'],
        ['?days=1000', '365', '365', '2025-12-10', '365'],
    ])('takes days from the URL %s, then storage %s', async (query, stored, days, since, url) => {
        if (stored) {
            window.localStorage.setItem('dip.directory.mtb.days', stored);
        }

        const {
            wrapper, 
            router, 
            client, 
        } = await setup({ path: `/mtb/patients${query}` });

        await flushPromises();
        expect(router.currentRoute.value.query.days).toBe(url);
        expect(listRequests(client).at(-1)!.since).toBe(since);
        expect((wrapper.get('select').element as HTMLSelectElement).value).toBe(days);
        expect(window.localStorage.getItem('dip.directory.mtb.days')).toBe(stored);
    });

    it('reads the stored days per use case', async () => {
        window.localStorage.setItem('dip.directory.mtb.days', '90');

        const { router } = await setup({ useCase: 'rd' });

        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-lastBoardDecision', 
            days: 'all', 
            unsolved: '1',
        });
    });

    it('stores a changed window, returns to page 1 and keeps the sort', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup({ path: '/mtb/patients?page=3&sort=-age&days=14' });

        await flushPromises();
        await wrapper.get('select').setValue('30');
        await flushPromises();
        expect(window.localStorage.getItem('dip.directory.mtb.days')).toBe('30');
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-age', 
            days: '30', 
        });
        expect(listRequests(client).at(-1)).toEqual({
            offset: '0',
            limit: '25',
            sort: '-age',
            since: '2026-11-10',
        });
        expect(wrapper.text()).toContain('1.284 Fälle mit Beschluss seit 10.11.2026');
    });

    it('sends no since and counts all cases for days=all', async () => {
        const { wrapper, client } = await setup({ path: '/mtb/patients?days=all' });

        await flushPromises();
        expect(listRequests(client)).toEqual([{
            offset: '0', 
            limit: '25', 
            sort: '-lastBoardDecision', 
        }]);
        expect(wrapper.text()).toContain('1.284 Fälle insgesamt');
        expect(wrapper.text()).not.toContain('Fälle ohne Beschluss erscheinen');
    });

    it('uses the singular for one case', async () => {
        const { wrapper } = await setup({ path: '/mtb/patients?days=14', handlers: { 'GET /mtb/queries/:id/patient-directory': () => ({ entries: [patient], size: 1 }) } });

        await flushPromises();
        expect(wrapper.text()).toContain('1 Fall mit Beschluss seit 26.11.2026');
    });

    it('offers the unsolved filter only for rd and ignores it in the URL for mtb', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup({ path: '/mtb/patients?unsolved=1' });

        await flushPromises();
        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Nur ungelöste Fälle');
        expect(listRequests(client).at(-1)!.unsolved).toBeUndefined();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-lastBoardDecision', 
            days: 'all', 
        });
    });

    it('filters rd to unsolved cases by default and toggles the filter', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup({ useCase: 'rd', path: '/rd/patients?page=2&sort=-id&days=30' });

        await flushPromises();

        const checkbox = wrapper.get('input[type="checkbox"]');

        expect(checkbox.element.closest('label')!.textContent).toContain('Nur ungelöste Fälle');
        expect((checkbox.element as HTMLInputElement).checked).toBe(true);
        expect(listRequests(client).at(-1)).toEqual({
            offset: '25',
            limit: '25',
            sort: '-id',
            since: '2026-11-10',
            unsolved: 'true',
        });
        expect(wrapper.text()).toContain('1.284 ungelöste Fälle mit Beschluss seit 10.11.2026');

        await checkbox.setValue(false);
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-id', 
            days: '30', 
            unsolved: '0',
        });
        expect(listRequests(client).at(-1)).toEqual({
            offset: '0',
            limit: '25',
            sort: '-id',
            since: '2026-11-10',
        });
        expect(wrapper.text()).toContain('1.284 Fälle mit Beschluss seit 10.11.2026');
        expect(window.localStorage.getItem('dip.directory.rd.days')).toBeNull();

        await checkbox.setValue(true);
        await flushPromises();
        expect(router.currentRoute.value.query.unsolved).toBe('1');
        expect(listRequests(client).at(-1)!.unsolved).toBe('true');
    });

    it('starts rd unchecked with unsolved=0 in the URL', async () => {
        const { wrapper, client } = await setup({ useCase: 'rd', path: '/rd/patients?days=all&unsolved=0' });

        await flushPromises();
        expect((wrapper.get('input[type="checkbox"]').element as HTMLInputElement).checked).toBe(false);
        expect(listRequests(client)).toEqual([{
            offset: '0', 
            limit: '25', 
            sort: '-lastBoardDecision', 
        }]);
        expect(wrapper.text()).toContain('1.284 Fälle insgesamt');
    });

    it('keeps the filters in returnTo, record links, sorting and paging', async () => {
        const path = '/rd/patients?page=2&sort=-id&days=30&unsolved=0';
        const { wrapper, router } = await setup({
            useCase: 'rd', 
            path, 
            actions: true, 
        });

        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe(path);
        expect(wrapper.get('.extra-action').attributes('href')).toBe(path);
        expect(wrapper.findAll('a').find((anchor) => anchor.text().includes('Patient öffnen'))!.attributes('href')).toContain(`from=${encodeURIComponent(path)}`);

        wrapper.findComponent(VCPagination).vm.$emit('load', { offset: 50 });
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '3', 
            sort: '-id', 
            days: '30', 
            unsolved: '0',
        });
        expect(wrapper.get('.extra-action').attributes('href')).toBe('/rd/patients?page=3&sort=-id&days=30&unsolved=0');

        await wrapper.findAll('[role="columnheader"]')[1]!.get('button').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: 'age', 
            days: '30', 
            unsolved: '0',
        });
    });

    it.each([
        ['mtb', '14', 'Keine Fälle mit Beschluss seit 26.11.2026.', true],
        ['rd', '14', 'Keine ungelösten Fälle mit Beschluss seit 26.11.2026.', true],
        ['mtb', '90', 'Keine Fälle mit Beschluss seit 11.09.2026.', false],
        ['rd', 'all', 'Keine ungelösten Fälle.', false],
    ] as const)('offers wider filters when %s has no cases for days=%s', async (useCase, days, text, widen) => {
        const { wrapper } = await setup({
            useCase,
            path: `/${useCase}/patients?days=${days}`,
            handlers: { [`GET /${useCase}/queries/:id/patient-directory`]: () => ({ entries: [], size: 0 }) },
        });

        await flushPromises();
        expect(wrapper.text()).toContain(text);

        const buttons = wrapper.findAll('button').map((button) => button.text());

        expect(buttons.includes('Zeitraum erweitern (90 Tage)')).toBe(widen);
        expect(buttons).toContain('Alle anzeigen');
    });

    it('widens the window to 90 days without storing it and focuses the still empty result', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup({
            useCase: 'rd',
            path: '/rd/patients?days=14',
            handlers: { 'GET /rd/queries/:id/patient-directory': () => ({ entries: [], size: 0 }) },
        });

        await flushPromises();
        await wrapper.findAll('button').find((button) => button.text() === 'Zeitraum erweitern (90 Tage)')!.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-lastBoardDecision', 
            days: '90', 
            unsolved: '1',
        });
        expect(window.localStorage.getItem('dip.directory.rd.days')).toBeNull();
        expect(listRequests(client).at(-1)).toMatchObject({ since: '2026-09-11', unsolved: 'true' });
        expect(document.activeElement!.tagName).toBe('P');
        expect(document.activeElement!.getAttribute('tabindex')).toBe('-1');
        expect(document.activeElement!.textContent).toContain('Keine ungelösten Fälle mit Beschluss seit 11.09.2026');
    });

    it('shows all cases on request without storing it and focuses the table', async () => {
        const {
            wrapper, 
            router, 
            client, 
        } = await setup({
            useCase: 'rd',
            path: '/rd/patients?days=14',
            handlers: { 'GET /rd/queries/:id/patient-directory': (req) => new URL(req.url).searchParams.has('since') ? { entries: [], size: 0 } : { entries: [patient], size: 1 } },
        });

        await flushPromises();
        await wrapper.findAll('button').find((button) => button.text() === 'Alle anzeigen')!.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({
            page: '1', 
            sort: '-lastBoardDecision', 
            days: 'all', 
            unsolved: '0',
        });
        expect(window.localStorage.getItem('dip.directory.rd.days')).toBeNull();
        expect(listRequests(client).at(-1)).toEqual({
            offset: '0', 
            limit: '25', 
            sort: '-lastBoardDecision', 
        });
        expect(document.activeElement).toBe(wrapper.get('[aria-label="Patienten des Standorts"]').element);
        expect(wrapper.text()).toContain('1 Fall insgesamt');
        expect(wrapper.text()).not.toContain('Alle anzeigen');
    });

    it.each([
        ['2026-12-08T22:59:00Z', '2026-11-25'],
        ['2026-12-08T23:30:00Z', '2026-11-26'],
        ['2026-12-09T10:00:00Z', '2026-11-26'],
        ['2026-12-09T22:59:00Z', '2026-11-26'],
        ['2026-12-09T23:00:00Z', '2026-11-27'],
    ])('counts the window in Berlin days at %s', async (now, since) => {
        vi.stubEnv('TZ', 'UTC');
        vi.setSystemTime(new Date(now));

        const { client } = await setup({ path: '/mtb/patients?days=14' });

        await flushPromises();
        expect(listRequests(client).at(-1)!.since).toBe(since);
    });
});

describe('patient directory row', () => {
    it.each([
        [false, 'Kurzkennung 5 5 S C M N', '55SCMN'],
        [true, 'Kurzkennung 5 5 S C M N, mehrfach vergeben', '55SCMN*'],
    ])('renders the short code with the pseudonym as tooltip (shared %s)', async (shared, spoken, shown) => {
        const { wrapper } = await setup({
            handlers: {
                'GET /mtb/queries/:id/patient-directory': () => ({
                    entries: [{
                        ...patient,
                        shortId: '55SCMN',
                        shortIdShared: shared,
                    }],
                    size: 1,
                }),
            },
        });

        await flushPromises();

        const cell = wrapper.findComponent(DPatientDirectoryRow).findAll('[role="cell"]')[0]!;
        const code = cell.get('[aria-hidden="true"]');

        expect(code.text()).toBe(shown);
        expect(code.classes()).toContain('font-bold');
        expect(code.attributes('title')).toBe(`Pseudonym ${patient.id}`);
        expect(cell.get('.sr-only').text()).toBe(spoken);
        expect(cell.text()).not.toContain(patient.id);
    });

    it('renders only the pseudonym without a short code', async () => {
        const { wrapper } = await setup();

        await flushPromises();

        const cell = wrapper.findComponent(DPatientDirectoryRow).findAll('[role="cell"]')[0]!;

        expect(cell.text()).toBe(patient.id);
        expect(cell.find('.sr-only').exists()).toBe(false);
        expect(cell.find('[title]').exists()).toBe(false);
    });

    it.each([true, false])('marks solved cases (%s)', async (solved) => {
        const entry = {
            ...patient,
            mainDiagnosis: { code: 'ORPHA:558', display: 'Marfan syndrome' },
            solved,
        };
        const { wrapper } = await setup({ useCase: 'rd', handlers: { 'GET /rd/queries/:id/patient-directory': () => ({ entries: [entry], size: 1 }) } });

        await flushPromises();

        const row = wrapper.findComponent(DPatientDirectoryRow);
        const cell = row.findAll('[role="cell"]')[4]!;

        expect(cell.attributes('aria-label')).toBe(`ORPHA:558 Marfan syndrome${solved ? ', gelöst' : ''}`);
        expect(cell.findAll('span').some((span) => span.text() === 'gelöst')).toBe(solved);
        expect(row.findAll('p')[1]!.attributes('title')).toBe(`Beschluss 03.11.2026 · ORPHA:558 Marfan syndrome${solved ? ' · gelöst' : ''}`);
    });

    it('focuses the open link for a single hit found by a six-character short code', async () => {
        const { wrapper, client } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => ({ entries: [{ ...patient, shortId: '55SCMN' }], size: 1 }) } });

        await flushPromises();
        await wrapper.get('input').setValue('55scmn');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(client.requests.find((req) => req.url.includes(':lookup'))?.body).toEqual({ id: '55scmn' });

        const hit = wrapper.get('[role="table"][aria-label="Treffer"]').getComponent(DPatientDirectoryRow);

        expect(document.activeElement).toBe(hit.get('a').element);
        expect(hit.get('.sr-only').text()).toBe('Kurzkennung 5 5 S C M N');
    });
});
