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
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: true, media: query } as MediaQueryList));
});
afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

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
        expect(new URL(client.requests.at(-1)!.url).searchParams.get('offset')).toBe('50');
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
        expect(wrapper.text()).toContain('1.284 insgesamt');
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
        expect(wrapper.find(`#${input.attributes('aria-describedby')}`).exists()).toBe(true);
    });

    it.each(['mtb', 'rd'])('renders the same demographic columns and the actions slot for %s', async (useCase) => {
        const { wrapper } = await setup({ useCase, actions: true });

        await flushPromises();
        expect(wrapper.text()).toContain('Weiblich');
        expect(wrapper.text()).toContain('Lebend');
        expect(wrapper.find('[role="table"]').attributes('aria-label')).toBe('Patienten des Standorts');
        expect(wrapper.find('.extra-action').attributes('href')).toBe(`/${useCase}/patients?page=1&sort=id`);
        expect(wrapper.find('.extra-action').text()).toBe(patient.id);

        const headers = wrapper.findAll('[role="columnheader"]');

        expect(headers[4]!.text()).toBe(useCase === 'rd' ? 'Diagnose' : 'Hauptdiagnose');
        expect(headers[5]!.text()).toBe('Letzter Beschluss');
        expect(wrapper.get(`#patient-directory-${  useCase  }-hint`).text()).toBe('Das Pseudonym, das der Standort an DNPM:DIP übermittelt: vollständig oder mindestens seine ersten 8 Zeichen. Nicht Name oder Patientennummer der Klinik. Groß- und Kleinschreibung spielen keine Rolle.');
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
        const heading = wrapper.findAll('h2').find((item) => item.text() === 'Treffer')!;

        expect(rows.map((row) => row.findAll('[role="cell"]')[0]!.text())).toEqual(entries.map((entry) => entry.id));
        expect(table.findAll('[role="columnheader"]')).toHaveLength(7);
        expect(table.findAll('button')).toHaveLength(0);
        expect(wrapper.find('[aria-live="polite"]').text()).toBe(size > 10 ? 'Mehr als 10 Treffer' : `${entries.length} Treffer`);
        expect(document.activeElement).toBe(full ? rows[0]!.get('a').element : heading.element);
        expect(heading.attributes('tabindex')).toBe('-1');
        expect(router.currentRoute.value.fullPath).toBe('/mtb/patients');
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(1);

        if (size > 10) {
            expect(wrapper.text()).toContain('Mehr als 10 Treffer. Die ersten 10 werden angezeigt; weitere Zeichen grenzen die Suche ein.');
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

    it.each(['unknown', 'unknown-long'])('uses the neutral miss text and selects the field for %s', async (value) => {
        const { wrapper } = await setup({ handlers: { 'POST /mtb/queries/:id/patient-directory:lookup': () => ({ entries: [], size: 0 }) } });

        await flushPromises();
        await wrapper.get('input').setValue(value);
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('Kein Patient mit diesem Pseudonym im Suchmodul dieses Standorts.');
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('Kein Treffer');
        expect(wrapper.text().includes('Für eine Suche nach dem Anfang eines Pseudonyms sind mindestens 8 Zeichen nötig.')).toBe(value.length < 8);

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
        expect(wrapper.find('[aria-live="polite"]').text()).toBe('1 Treffer');
    });

    it.each([
        ...['id', '-id', 'age', '-age', 'mainDiagnosis', '-mainDiagnosis', 'lastBoardDecision', '-lastBoardDecision'].map((order) => [`?page=3&sort=${order}`, '100', order]),
        ['?page=3&sort=-age', '100', '-age'],
        ['?page=3&sort=age.value', '100', 'id'],
        ['?page=3&sort=-age.value', '100', 'id'],
        ['?page=-2&sort=diagnosis', '0', 'id'],
        ['?page=1.5&sort=id', '0', 'id'],
        ['?page=9007199254740992&sort=id', '0', 'id'],
        ['?page=2&page=3&sort=id&sort=-id', '0', 'id'],
    ])('loads allow-listed URL state %s', async (query, offset, sort) => {
        const { client } = await setup({ path: `/mtb/patients${query}` });

        await flushPromises();

        const request = client.requests.find((req) => req.url.includes('patient-directory'))!;

        expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
            offset,
            limit: '50',
            sort,
        });
    });

    it('toggles all eight sort values with aria-sort and updates URL paging', async () => {
        const {
            wrapper,
            router,
            client,
        } = await setup();

        await flushPromises();

        const headers = () => wrapper.findAll('[role="columnheader"]');

        expect(headers()[0]!.attributes('aria-sort')).toBe('ascending');

        for (const [head, sort] of [[0, '-id'], [1, 'age'], [1, '-age'], [4, 'mainDiagnosis'], [4, '-mainDiagnosis'], [5, 'lastBoardDecision'], [5, '-lastBoardDecision'], [0, 'id']] as const) {
            await headers()[head]!.get('button').trigger('click');
            await flushPromises();
            expect(router.currentRoute.value.query).toEqual({ page: '1', sort });
            expect(headers()[head]!.attributes('aria-sort')).toBe(sort.startsWith('-') ? 'descending' : 'ascending');
            expect(headers().filter((header) => header.findComponent(VCIcon).exists())).toHaveLength(1);
            expect(headers()[head]!.getComponent(VCIcon).props('name')).toBe(sort.startsWith('-') ? 'fa6-solid:arrow-down' : 'fa6-solid:arrow-up');
            expect(new URL(client.requests.at(-1)!.url).searchParams.get('sort')).toBe(sort);
        }

        wrapper.findComponent(VCPagination).vm.$emit('load', { offset: 100 });
        await flushPromises();
        expect(router.currentRoute.value.query.page).toBe('3');
    });

    it('keeps rows visible and busy while another page loads', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryPatientDirectory>();
        const { wrapper, router } = await setup({ handlers: { 'GET /mtb/queries/:id/patient-directory': (req) => new URL(req.url).searchParams.get('offset') === '50' ? promise : { entries: [patient], size: 1284 } } });

        await flushPromises();
        await router.push('/mtb/patients?page=2&sort=id');
        await flushPromises();
        expect(wrapper.text()).toContain(patient.id);
        expect(wrapper.get('[role="table"]').attributes('aria-busy')).toBe('true');
        expect(wrapper.get('[role="table"]').classes()).toContain('opacity-60');
        complete({ entries: [{ ...patient, id: 'second-page' }], size: 1284 });
        await flushPromises();
        expect(wrapper.text()).toContain('second-page');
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
        expect(router.currentRoute.value.query).toEqual({ page: '1', sort: '-age' });
        expect(client.requests.find((req) => req.url.includes(':lookup'))?.url).toContain('/query-2/');
        expect(client.requests.filter((req) => req.url.includes('/query-2/patient-directory?')).map((req) => new URL(req.url).searchParams.get('offset'))).toEqual(['100', '0']);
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

        expect(href).toBe(`/mtb/query/query-1/patients/${encodeURIComponent(patient.id)}?from=${encodeURIComponent('/mtb/patients?page=2&sort=-id')}`);

        const before = client.requests.length;

        await link.trigger('click', { ctrlKey: true });
        await nextTick();
        expect(client.requests).toHaveLength(before);
        changed = true;
        await link.trigger('click', { button: 0 });
        await flushPromises();
        expect(router.currentRoute.value.path).toBe(`/mtb/query/query-2/patients/${encodeURIComponent(patient.id)}`);
        expect(router.currentRoute.value.query.from).toBe('/mtb/patients?page=2&sort=-id');
    });
});
