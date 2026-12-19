import { registerPages } from '@dnpm-dip/nuxt-kit';
import {
    addPlugin,
    addServerHandler,
    createResolver,
    defineNuxtModule,
} from '@nuxt/kit';
import { AssistantRoute } from './runtime/shared/constants';

export default defineNuxtModule({
    meta: {
        name: '@dnpm-dip/assistant',
        configKey: 'assistant',
    },
    defaults: {},
    async setup() {
        const resolver = createResolver(import.meta.url);

        await registerPages({
            baseURL: '/assistant/',
            rootDir: import.meta.url,
        });

        addPlugin(resolver.resolve('./runtime/plugins/register'));

        addServerHandler({
            route: AssistantRoute.CHAT,
            method: 'post',
            handler: resolver.resolve('./runtime/server/chat.post'),
        });
        addServerHandler({
            route: AssistantRoute.FEEDBACK,
            method: 'post',
            handler: resolver.resolve('./runtime/server/feedback.post'),
        });
    },
});
