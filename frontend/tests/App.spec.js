import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import App from '../src/App.vue';
import { setAccessToken, setUnauthorizedHandler } from '../src/api/httpClient.js';
import { SESSION_STORAGE_KEY, useAuthStore } from '../src/stores/auth.js';
import { useOrdersStore } from '../src/stores/orders.js';

function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

const EMPTY_BOARD = {
  orders: [],
  summary: {
    total: 0,
    filteredTotal: 0,
    activeCount: 0,
    overdueCount: 0,
    averagePriorityScore: 0,
    byStatus: { pending: 0, in_progress: 0, on_hold: 0, completed: 0, cancelled: 0 },
  },
  pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 },
};

const SESSION_EXPIRED = jsonResponse(401, {
  error: { code: 'TOKEN_EXPIRED', message: 'Your session has expired. Please sign in again.', details: null },
});

function inOneHour() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString();
}

describe('App sign-in flow', () => {
  let wrapper;
  let pinia;
  let ordersResponse;
  let fetchMock;

  beforeEach(() => {
    sessionStorage.clear();
    ordersResponse = () => jsonResponse(200, EMPTY_BOARD);
    fetchMock = vi.fn(async (url) => {
      if (url === '/api/auth/login') {
        return jsonResponse(200, {
          token: 'issued.jwt.token',
          token_type: 'Bearer',
          expires_at: inOneHour(),
          user: { username: 'planner' },
        });
      }
      if (url.startsWith('/api/orders')) {
        return ordersResponse();
      }
      throw new Error(`Unexpected request to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    useAuthStore(pinia).logout();
    wrapper?.unmount();
    wrapper = undefined;
    setAccessToken(null);
    setUnauthorizedHandler(null);
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  /** Starts the app the way main.js does. */
  async function startApp() {
    pinia = createPinia();
    useAuthStore(pinia).initialize();
    wrapper = mount(App, { global: { plugins: [pinia] }, attachTo: document.body });
    await flushPromises();
  }

  async function signIn() {
    await wrapper.get('[name="username"]').setValue('planner');
    await wrapper.get('[name="password"]').setValue('correct-horse-battery');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  }

  function orderRequests() {
    return fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/orders'));
  }

  function isShowingDashboard() {
    return wrapper.find('[aria-label="Production summary"]').exists();
  }

  it('shows only the sign-in form, and requests no orders, until the user signs in', async () => {
    await startApp();

    expect(wrapper.get('h1').text()).toBe('Sign in');
    expect(isShowingDashboard()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('opens the dashboard after sign-in and sends the token with order requests', async () => {
    await startApp();

    await signIn();

    expect(isShowingDashboard()).toBe(true);
    expect(wrapper.get('[data-testid="signed-in-user"]').text()).toBe('planner');
    expect(orderRequests()).toHaveLength(1);
    expect(orderRequests()[0][1].headers.Authorization).toBe('Bearer issued.jwt.token');
    expect(document.activeElement).toBe(wrapper.get('h1').element);
  });

  it('keeps the user signed in across a page reload in the same tab', async () => {
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: 'saved.jwt.token', username: 'planner', expiresAt: inOneHour() }),
    );

    await startApp();

    expect(isShowingDashboard()).toBe(true);
    expect(orderRequests()[0][1].headers.Authorization).toBe('Bearer saved.jwt.token');
  });

  it('returns to the sign-in form on sign-out and forgets the session', async () => {
    await startApp();
    await signIn();

    await wrapper.get('[data-testid="sign-out"]').trigger('click');
    await flushPromises();

    expect(isShowingDashboard()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe('You have signed out.');
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('returns to the sign-in form with the reason when the API rejects the token', async () => {
    await startApp();
    await signIn();
    ordersResponse = () => SESSION_EXPIRED;

    await wrapper.findAll('button').find((button) => button.text() === 'Refresh').trigger('click');
    await flushPromises();

    expect(isShowingDashboard()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe('Your session has expired. Please sign in again.');
  });

  it('says when the list was last loaded', async () => {
    await startApp();
    expect(wrapper.find('[data-testid="last-updated"]').exists()).toBe(false);

    await signIn();

    const note = wrapper.get('[data-testid="last-updated"]');
    expect(note.text()).toMatch(/^Last updated \S/);
    expect(Number.isNaN(Date.parse(note.get('time').attributes('datetime')))).toBe(false);
  });

  it('filters the list by status when a summary card is chosen, and clears it on a second click', async () => {
    await startApp();
    await signIn();

    await wrapper.get('[data-testid="kpi-in_progress"]').trigger('click');
    await flushPromises();

    expect(orderRequests().at(-1)[0]).toContain('status=in_progress');
    expect(wrapper.get('[data-testid="status-filter-trigger"]').text()).toContain('In Progress');

    await wrapper.get('[data-testid="kpi-in_progress"]').trigger('click');
    await flushPromises();

    expect(orderRequests().at(-1)[0]).not.toContain('status=');
  });

  it('makes room at the end of the page while an error message shows, until it is dismissed', async () => {
    await startApp();
    await signIn();
    const shell = () => wrapper.get('.dashboard-shell');
    expect(shell().classes()).not.toContain('dashboard-shell--error-shown');

    useOrdersStore(pinia).error = 'Failed to update order status.';
    await flushPromises();

    expect(wrapper.get('.toast--error[role="alert"]').text()).toContain('Failed to update order status.');
    expect(shell().classes()).toContain('dashboard-shell--error-shown');

    await wrapper.findAll('button').find((button) => button.text() === 'Dismiss').trigger('click');
    await flushPromises();

    expect(wrapper.find('.toast--error').exists()).toBe(false);
    expect(shell().classes()).not.toContain('dashboard-shell--error-shown');
  });

  it('starts with a clean board after signing back in', async () => {
    await startApp();
    await signIn();
    ordersResponse = () => SESSION_EXPIRED;
    await wrapper.findAll('button').find((button) => button.text() === 'Refresh').trigger('click');
    await flushPromises();
    ordersResponse = () => jsonResponse(200, EMPTY_BOARD);

    await signIn();

    expect(isShowingDashboard()).toBe(true);
    expect(wrapper.find('.message-banner--error').exists()).toBe(false);
  });
});
