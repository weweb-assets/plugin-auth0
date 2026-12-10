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
        const plugin = await loadPlugin(context);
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

async function loadPlugin(context) {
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
    return module.namespace.default;
}

test('ends the Auth0 session through the editor when logging out of embedded Preview', async () => {
    const values = {};
    const context = vm.createContext({
        wwLib: {
            wwWebsiteData: { getInfo: () => ({ homePageId: home }) },
            editor: {
                isolatedCanvas: true,
                embeddedAuthCallback: page => 'https://project-editor.weweb.io/' + page,
                providerLogout: url => opened.push(url),
            },
            wwVariable: { updateValue: (key, value) => (values[key] = value) },
        },
    });
    const opened = [];
    const plugin = await loadPlugin(context);
    plugin.id = 'auth0';
    plugin.settings = { publicData: { afterNotSignInPageId: home } };
    let finish;
    let authenticated = true;
    plugin.client = {
        async logout({ openUrl, logoutParams }) {
            const finished = new Promise(resolve => (finish = resolve));
            assert.equal(logoutParams.returnTo, 'https://project-editor.weweb.io/');
            await openUrl('https://tenant.auth0.com/v2/logout');
            assert.equal(opened.join(), 'https://tenant.auth0.com/v2/logout');
            await finished;
            authenticated = false;
        },
        async isAuthenticated() {
            return authenticated;
        },
    };
    const pending = plugin.logout();
    finish();
    await pending;
    assert.equal(values['auth0-isAuthenticated'], false);
    assert.equal(values['auth0-accessToken'], null);
    assert.equal(values['auth0-user'], null);
});
