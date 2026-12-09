import { createAuth0Client } from '@auth0/auth0-spa-js';

/* wwEditor:start */
import './components/Configuration/SettingsEdit.vue';
import './components/Configuration/SettingsSummary.vue';
import './components/Functions/Login.vue';
import './components/Functions/ChangeUserPassword.vue';
import './components/Functions/UpdateUserProfile.vue';
import './components/Functions/UpdateUserEmail.vue';
import {
    GET_AUTH0_ROLES,
    GET_AUTH0_USERS,
    GET_AUTH0_CLIENTS,
    CREATE_AUTH0_CLIENT,
    UPDATE_AUTH0_CLIENT,
    GET_AUTH0_RULES,
    CREATE_AUTH0_RULE,
    GET_AUTH0_CONNECTIONS,
    UPDATE_CURRENT_USER,
} from './graphql';
/* wwEditor:end */

const ACCESS_COOKIE_NAME = 'session';

const claimNamespace = 'https://auth0.weweb.io/';

/* wwEditor:start */
function legacyAuthPage(pageId) {
    const website = wwLib.wwWebsiteData.getInfo();
    return pageId !== website.homePageId && wwLib.wwWebsiteData.getPages().some(page => page.id === pageId)
        ? pageId
        : '';
}
/* wwEditor:end */

function projectUser(user) {
    if (!user) return null;
    const claims = JSON.parse(JSON.stringify(user));
    return Object.fromEntries(
        Object.entries(claims).map(([name, value]) => [
            name.startsWith(claimNamespace) ? name.slice(claimNamespace.length) : name,
            value,
        ])
    );
}

/* wwEditor:start */
// The SDK cache belongs to this connection in this preview tab, including across provider redirects.
function previewCache(connection) {
    const prefix = `ww-auth0:${JSON.stringify(connection)}:`;
    return {
        get(key) {
            const entry = sessionStorage.getItem(prefix + key);
            return entry ? JSON.parse(entry) : undefined;
        },
        set(key, value) {
            sessionStorage.setItem(prefix + key, JSON.stringify(value));
        },
        remove(key) {
            sessionStorage.removeItem(prefix + key);
        },
        allKeys() {
            return Object.keys(sessionStorage)
                .filter(key => key.startsWith(prefix))
                .map(key => key.slice(prefix.length));
        },
    };
}
/* wwEditor:end */

export default {
    /*=============================================m_ÔÔ_m=============================================\
        Plugin API
    \================================================================================================*/
    async _onLoad() {
        await this.createClient();
    },
    /* wwEditor:start */
    async onPreviewSettingsChanged() {
        await this.createClient();
        await this._initAuth();
    },
    /* wwEditor:end */
    async _initAuth() {
        if (!this.client) return;
        await this.checkRedirectCallback();
        await this.checkIsAuthenticated();
    },
    _getUserRoles() {
        const roles = this.user?.roles;
        if (Array.isArray(roles)) return roles;
        return typeof roles === 'string' && roles.length ? [roles] : [];
    },
    _matchRoles(roles) {
        const assigned = this._getUserRoles();
        return roles.every(role => assigned.includes(role));
    },

    /*=============================================m_ÔÔ_m=============================================\
        Auth API
    \================================================================================================*/
    /* wwEditor:start */
    async _adminGetRoles() {
        const { data } = await wwLib.$apollo.query({
            query: GET_AUTH0_ROLES,
            variables: {
                designId: this.settings.designId,
                settingsId: this.settings.id,
            },
            fetchPolicy: 'network-only',
        });
        return data.getAuth0Roles.data;
    },
    async _adminGetUsers() {
        const { data } = await wwLib.$apollo.query({
            query: GET_AUTH0_USERS,
            variables: {
                designId: this.settings.designId,
                settingsId: this.settings.id,
            },
            fetchPolicy: 'network-only',
        });
        return data.getAuth0Users.data;
    },
    /* wwEditor:end */
    /*=============================================m_ÔÔ_m=============================================\
        Auth0 API
    \================================================================================================*/
    client: null,
    async createClient() {
        const {
            domain,
            customDomain,
            SPAClientId: client_id,
            afterSignInPageId,
            audience,
            scope,
        } = this.settings.publicData;
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) {
            const revision = Symbol();
            this.previewClientRevision = revision;
            this.client = null;
            wwLib.wwVariable.updateValue(`${this.id}-user`, null);
            wwLib.wwVariable.updateValue(`${this.id}-isAuthenticated`, false);
            wwLib.wwVariable.updateValue(`${this.id}-accessToken`, null);
            if ((!domain && !customDomain) || !client_id) return;
            const project = wwLib.wwWebsiteData.getInfo();
            const returnPage = afterSignInPageId || project.homePageId;
            const client = await createAuth0Client({
                domain: customDomain || domain,
                clientId: client_id,
                cache: previewCache([
                    project.id,
                    this.id,
                    customDomain || domain,
                    client_id,
                    audience || '',
                    scope || '',
                ]),
                authorizationParams: {
                    audience,
                    scope: scope || 'openid profile email',
                    redirect_uri:
                        wwLib.editor.embeddedAuthCallback?.(legacyAuthPage(afterSignInPageId)) ||
                        wwLib.editor.previewAuthReturn?.('signin', returnPage) ||
                        window.location.href.split(/[?#]/)[0],
                },
            });
            if (revision === this.previewClientRevision) this.client = client;
            return;
        }
        /* wwEditor:end */
        if ((!domain && !customDomain) || !client_id) return;

        /* wwEditor:start */
        const website = wwLib.wwWebsiteData.getInfo();
        const page = wwLib.wwWebsiteData.getPages().find(page => page.id === afterSignInPageId);
        const isHomePage = page && page.id === website.homePageId;
        const redirectUriEditor =
            page && !isHomePage ? `${window.location.origin}/${page.id}` : `${window.location.origin}/`;
        this.client = await createAuth0Client({
            domain: customDomain || domain,
            clientId: client_id,
            authorizationParams: {
                audience,
                scope: scope || 'openid profile email',
                redirect_uri: redirectUriEditor,
            },
        });
        if (wwLib.envMode === 'production')
            updateClient(this.settings, this.settings.publicData.SPAClientId, getSPAClientRedirection(this.settings));
        checkRules(this.settings);
        /* wwEditor:end */
        /* wwFront:start */
        const defaultLang = wwLib.wwWebsiteData.getInfo().langs.find(lang => lang.default);
        const pagePath = wwLib.wwPageHelper.getPagePath(afterSignInPageId, defaultLang.lang);
        this.client = await createAuth0Client({
            domain: customDomain || domain,
            clientId: client_id,
            authorizationParams: {
                audience,
                scope: scope || 'openid profile email',
                redirect_uri: `${window.location.origin}${pagePath}`,
            },
        });
        /* wwFront:end */
    },
    async checkRedirectCallback() {
        try {
            /* wwEditor:start */
            if (wwLib.editor?.isolatedCanvas) {
                const callback = wwLib.editor.takePreviewAuthResponse?.();
                if (!callback) return;
                const params = new URL(callback).searchParams;
                if (!params.has('state') || (!params.has('code') && !params.has('error'))) return;
                await this.client.handleRedirectCallback(callback);
                await this.setCookieSession();
                return;
            }
            /* wwEditor:end */
            const _window = wwLib.manager ? wwLib.getEditorWindow() : wwLib.getFrontWindow();
            const params = new URLSearchParams(_window.location.search);
            if (params.has('code') && params.has('state')) {
                await this.client.handleRedirectCallback();
                await this.setCookieSession();
                this.redirectAfterSignIn();
            }
        } catch (err) {
            wwLib.wwLog.error(err);
        }
    },
    async checkIsAuthenticated() {
        const client = this.client;
        if (!client) return;
        const isAuthenticated = await client.isAuthenticated();
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) {
            const accessToken = isAuthenticated ? await client.getTokenSilently() : null;
            const user = isAuthenticated ? await client.getUser() : null;
            if (this.client !== client) return;
            wwLib.wwVariable.updateValue(`${this.id}-isAuthenticated`, isAuthenticated);
            wwLib.wwVariable.updateValue(`${this.id}-accessToken`, accessToken);
            wwLib.wwVariable.updateValue(`${this.id}-user`, projectUser(user));
            return;
        }
        /* wwEditor:end */
        wwLib.wwVariable.updateValue(`${this.id}-isAuthenticated`, isAuthenticated);
        const accessToken = window.vm.config.globalProperties.$cookie.getCookie(ACCESS_COOKIE_NAME);
        wwLib.wwVariable.updateValue(`${this.id}-accessToken`, accessToken);
        const user = await this.client.getUser();
        wwLib.wwVariable.updateValue(`${this.id}-user`, projectUser(user));
    },
    async loginWithPopup({ screenHint, organization }) {
        try {
            const authorizationParams = { screen_hint: screenHint, organization };
            /* wwEditor:start */
            if (wwLib.editor?.openEmbeddedAuthPopup) {
                const client = this.client;
                const popup = wwLib.editor.openEmbeddedAuthPopup();
                try {
                    let callback;
                    await client.loginWithRedirect({
                        authorizationParams: {
                            ...authorizationParams,
                            redirect_uri:
                                wwLib.editor.embeddedAuthCallback?.(
                                    legacyAuthPage(this.settings.publicData.afterSignInPageId)
                                ) || window.location.origin + '/auth/preview/signin',
                        },
                        openUrl: async url => {
                            callback = (await popup.navigate(url)).url;
                        },
                    });
                    if (this.client !== client) return;
                    await client.handleRedirectCallback(callback);
                    if (this.client !== client) return;
                    const token = await client.getTokenSilently();
                    if (this.client !== client) return;
                    await this.setCookieSession(token);
                    if (this.client === client) this.redirectAfterSignIn();
                    return;
                } finally {
                    popup.close();
                }
            }
            /* wwEditor:end */
            await this.client.loginWithPopup({ authorizationParams });
            await this.setCookieSession();
            this.redirectAfterSignIn();
        } catch (err) {
            wwLib.wwLog.error(err);
        } finally {
            this.checkIsAuthenticated();
        }
    },
    loginWithRedirect({ screenHint, organization }) {
        /* wwEditor:start */
        if (!wwLib.editor?.isolatedCanvas || wwLib.editor.openEmbeddedAuthPopup)
            return this.loginWithPopup({ screenHint, organization });
        if (!wwLib.editor.previewAuthReturn) throw new Error('Open the preview in a new tab to sign in with Auth0.');
        /* wwEditor:end */
        return this.client.loginWithRedirect({ authorizationParams: { screen_hint: screenHint, organization } });
    },
    logout() {
        this.removeCookieSession();
        /* wwEditor:start */
        const website = wwLib.wwWebsiteData.getInfo();
        if (wwLib.editor?.isolatedCanvas) {
            if (!wwLib.editor.previewAuthReturn) throw new Error('Open the preview in a new tab to sign out of Auth0.');
            const page = this.settings.publicData.afterNotSignInPageId || website.homePageId;
            return this.client.logout({ logoutParams: { returnTo: wwLib.editor.previewAuthReturn('signout', page) } });
        }
        const homePageId = website.homePageId;
        const page = wwLib.wwWebsiteData
            .getPages()
            .find(page => page.id === this.settings.publicData.afterNotSignInPageId);
        this.client.logout({
            logoutParams: {
                returnTo: `${window.location.origin}/${page.id === homePageId ? '' : page.id}`,
            },
        });
        /* wwEditor:end */
        /* wwFront:start */
        const pagePath = wwLib.wwPageHelper.getPagePath(this.settings.publicData.afterNotSignInPageId);
        return this.client.logout({ logoutParams: { returnTo: `${window.location.origin}${pagePath}` } });
        /* wwFront:end */
    },
    removeCookieSession() {
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) {
            wwLib.wwVariable.updateValue(`${this.id}-accessToken`, null);
            return;
        }
        window.vm.config.globalProperties.$cookie.removeCookie('session', {
            domain: window.location.hostname.replace(/^.*?-?editor/, ''),
        });
        /* wwEditor:end */
        /* wwFront:start */
        window.vm.config.globalProperties.$cookie.removeCookie('session');
        /* wwFront:end */
        wwLib.wwVariable.updateValue(`${this.id}-accessToken`, null);
    },
    async setCookieSession(token = null) {
        const sessionToken = token || (await this.client.getTokenSilently());
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) {
            wwLib.wwVariable.updateValue(`${this.id}-accessToken`, sessionToken);
            return;
        }
        /* wwEditor:end */
        window.vm.config.globalProperties.$cookie.setCookie('session', sessionToken, {
            /* wwEditor:start */
            domain: window.location.hostname.replace(/^.*?-?editor/, ''),
            /* wwEditor:end */
            secure: true,
            sameSite: 'Lax',
        });
        wwLib.wwVariable.updateValue(`${this.id}-accessToken`, sessionToken);
    },
    redirectAfterSignIn() {
        /* wwFront:start */
        const pagePath = wwLib.wwPageHelper.getPagePath(this.settings.publicData.afterSignInPageId);
        wwLib.goTo(pagePath);
        /* wwFront:end */
        /* wwEditor:start */
        wwLib.goTo(this.settings.publicData.afterSignInPageId);
        /* wwEditor:end */
    },
    async changeUserPassword({ connection, email }) {
        if (!email) return;

        const response = await axios.post(`https://${this.settings.publicData.domain}/dbconnections/change_password`, {
            connection,
            email,
        });

        return response.data;
    },
    async updateUserProfile({ familyName, givenName, nickname, username, name, picture, metadata }, wwUtils) {
        const data = {
            familyName,
            givenName,
            nickname,
            username,
            name,
            picture,
            metadata: (metadata || []).reduce((obj, item) => ({ ...obj, [item.key]: item.value }), {}),
        };
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) await updatePreviewUser(this.client, wwUtils);
        else await updateCurrentUser(this.settings, data);
        /* wwEditor:end */
        /* wwFront:start */
        await axios.patch(`${window.location.origin}/ww/settings/${this.settings.id}/auth0/users/current`, {
            accessToken: this.accessToken,
            data,
        });
        /* wwFront:end */
        await wwLib.wwPlugins.auth0.client.getTokenSilently({ cacheMode: 'off' });
        const user = await this.client.getUser();
        wwLib.wwVariable.updateValue(`${this.id}-user`, projectUser(user));
    },
    async updateUserEmail({ email }, wwUtils) {
        const data = { email };
        /* wwEditor:start */
        if (wwLib.editor?.isolatedCanvas) await updatePreviewUser(this.client, wwUtils);
        else await updateCurrentUser(this.settings, data);
        /* wwEditor:end */
        /* wwFront:start */
        await axios.patch(`${window.location.origin}/ww/settings/${this.settings.id}/auth0/users/current`, {
            accessToken: this.accessToken,
            data,
        });
        /* wwFront:end */
        this.logout();
    },
};

/* wwEditor:start */
/*=============================================m_ÔÔ_m=============================================\
    Clients
\================================================================================================*/
export const getClients = async (settings, domain, token) => {
    const { data } = await wwLib.$apollo.query({
        query: GET_AUTH0_CLIENTS,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
            domain,
            token,
        },
        fetchPolicy: 'network-only',
    });
    return data.getAuth0Clients.data;
};

export const createClient = async (settings, clientData, domain, token) => {
    const { data } = await wwLib.$apollo.mutate({
        mutation: CREATE_AUTH0_CLIENT,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
            domain,
            token,
            data: clientData,
        },
    });
    return data.createAuth0Client.data;
};

export const updateClient = async (settings, clientId, clientData) => {
    const { data } = await wwLib.$apollo.mutate({
        mutation: UPDATE_AUTH0_CLIENT,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
            clientId,
            data: clientData,
        },
    });
    return data.updateAuth0Client.data;
};

export const getSPAClientRedirection = settings => {
    const customDomain = wwLib.wwWebsiteData.getInfo().names[0];
    const getUrls = pageId => {
        const page = wwLib.wwWebsiteData.getPages().find(page => page.id === pageId);
        if (!page) return [];
        const isHomePageId = page.id === wwLib.wwWebsiteData.getInfo().homePageId;
        const editorUrl = `${window.location.origin}/${isHomePageId ? '' : page.id}`;
        const frontUrls = page.langs
            .map(lang => [
                `${window.location.origin}${wwLib.wwPageHelper.getPagePath(page.id, lang)}`,
                customDomain && `https://${customDomain.name}${wwLib.wwPageHelper.getPagePath(page.id, lang)}`,
            ])
            .flat()
            .filter(item => item);
        return [...frontUrls, editorUrl];
    };
    const origins = [
        window.location.origin,
        customDomain && customDomain.name && `https://${customDomain.name}`,
        `${window.location.origin}`,
    ].filter(item => item);
    return {
        callbacks: getUrls(settings.publicData.afterSignInPageId),
        allowed_logout_urls: getUrls(settings.publicData.afterNotSignInPageId),
        allowed_origins: origins,
        web_origins: origins,
    };
};

export const SPA_CLIENT = {
    app_type: 'spa',
    token_endpoint_auth_method: 'none',
    jwt_configuration: {
        alg: 'RS256',
    },
};

/*=============================================m_ÔÔ_m=============================================\
    Rules
\================================================================================================*/
const getRules = async settings => {
    const { data } = await wwLib.$apollo.query({
        query: GET_AUTH0_RULES,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
        },
        fetchPolicy: 'network-only',
    });
    return data.getAuth0Rules.data;
};

const createRule = async (settings, ruleData) => {
    const { data } = await wwLib.$apollo.mutate({
        mutation: CREATE_AUTH0_RULE,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
            data: ruleData,
        },
    });
    return data.createAuth0Rule.data;
};

const checkRules = async settings => {
    const rules = await getRules(settings);
    const isUserRolesRule = rules.some(rule => rule.name === USER_ROLES_RULE.name);
    const isUserMetaRule = rules.some(rule => rule.name === USER_META_RULE.name);
    if (!isUserRolesRule) createRule(settings, USER_ROLES_RULE);
    if (!isUserMetaRule) createRule(settings, USER_META_RULE);
};

const USER_ROLES_RULE = {
    name: 'WeWeb - Enrich user with roles',
    script: `function addRoles(user, context, callback) {
    // Roles should only be set to verified users.
    if (!user.email || !user.email_verified) {
        return callback(null, user, context);
    }

    context.idToken['https://auth0.weweb.io/roles'] = context.authorization.roles;
    context.accessToken['https://auth0.weweb.io/roles'] = context.authorization.roles;

    return callback(null, user, context);
}`,
    enabled: true,
};

const USER_META_RULE = {
    name: 'WeWeb - Enrich user with metadata',
    script: `function addRoles(user, context, callback) {

    context.idToken['https://auth0.weweb.io/metadata'] = user.user_metadata;
    context.accessToken['https://auth0.weweb.io/metadata'] = user.user_metadata;

    return callback(null, user, context);
}`,
    enabled: true,
};

/*=============================================m_ÔÔ_m=============================================\
    Connections
\================================================================================================*/
export const getConnections = async settings => {
    const { data } = await wwLib.$apollo.query({
        query: GET_AUTH0_CONNECTIONS,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
        },
        fetchPolicy: 'network-only',
    });
    return data.getAuth0Connections.data;
};

/*=============================================m_ÔÔ_m=============================================\
    Users
\================================================================================================*/
async function updatePreviewUser(client, wwUtils) {
    if (!client || !wwUtils?.runPreviewAction) throw Error('Sign in to the preview to update the current user.');
    const accessToken = await client.getTokenSilently();
    const claims = await client.getIdTokenClaims();
    if (!accessToken || !claims?.__raw) throw Error('Sign in to the preview to update the current user.');
    await wwUtils.runPreviewAction({ accessToken, idToken: claims.__raw });
}

const updateCurrentUser = async (settings, userData) => {
    const { data } = await wwLib.$apollo.mutate({
        mutation: UPDATE_CURRENT_USER,
        variables: {
            designId: settings.designId,
            settingsId: settings.id,
            data: userData,
        },
    });
    return data.updateAuth0CurrentUser.data;
};
/* wwEditor:end */
