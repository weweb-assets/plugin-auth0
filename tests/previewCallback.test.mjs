import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const home = '3de75901-146a-4639-967c-5f5e640fb862';
const destination = '37d03bf1-a671-4d4b-8b64-1cc01ce62956';
const editor = 'https://project-editor.example.test';

for (const [page, route] of [
    [home, '/'],
    [destination, '/' + destination],
]) {
    test(`uses the original editor callback ${route} for both login actions in embedded Preview`, async () => {
        const callback = editor + route;
        const seen = [];
        const completed = [];
        const client = {
            async loginWithRedirect({ authorizationParams, openUrl }) {
                seen.push(authorizationParams.redirect_uri);
                await openUrl(authorizationParams.redirect_uri);
            },
            async handleRedirectCallback(value) {
                completed.push(value);
            },
            async getTokenSilently() {
                return 'preview-token';
            },
        };
        const context = vm.createContext({
            window: { location: { origin: 'https://canvas.example.test' } },
            wwLib: {
                wwWebsiteData: {
                    getInfo: () => ({ homePageId: home }),
                    getPages: () => [{ id: home }, { id: destination }],
                },
                wwLog: {
                    error(error) {
                        throw error;
                    },
                },
                editor: {
                    isolatedCanvas: true,
                    embeddedAuthCallback: id => `${editor}/${id}`,
                    openEmbeddedAuthPopup: () => ({
                        async navigate(uri) {
                            return { url: uri + '?code=fixture&state=fixture' };
                        },
                        close() {},
                    }),
                },
            },
        });
        const source = await readFile(new URL('../src/wwPlugin.js', import.meta.url), 'utf8');
        const module = new vm.SourceTextModule(source, { context });
        await module.link(specifier => {
            const bindings = {
                '@auth0/auth0-spa-js': ['createAuth0Client'],
                './graphql': [
                    'GET_AUTH0_ROLES',
                    'GET_AUTH0_USERS',
                    'GET_AUTH0_CLIENTS',
                    'CREATE_AUTH0_CLIENT',
                    'UPDATE_AUTH0_CLIENT',
                    'GET_AUTH0_RULES',
                    'CREATE_AUTH0_RULE',
                    'GET_AUTH0_CONNECTIONS',
                    'UPDATE_CURRENT_USER',
                ],
            };
            const names = bindings[specifier] || ['default'];
            return new vm.SyntheticModule(
                names,
                function () {
                    for (const name of names) this.setExport(name, () => undefined);
                },
                { context }
            );
        });
        await module.evaluate();
        const plugin = module.namespace.default;
        plugin.client = client;
        plugin.settings = { publicData: { afterSignInPageId: page } };
        plugin.setCookieSession = () => undefined;
        plugin.redirectAfterSignIn = () => undefined;
        plugin.checkIsAuthenticated = () => undefined;

        await plugin.loginWithPopup({});
        await plugin.loginWithRedirect({});
        assert.deepEqual(seen, [callback, callback]);
        assert.deepEqual(completed, [
            callback + '?code=fixture&state=fixture',
            callback + '?code=fixture&state=fixture',
        ]);
    });
}
