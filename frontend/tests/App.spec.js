import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import App from '../src/App.vue';
import { setAccessToken, setUnauthorizedHandler } from '../src/api/httpClient.js';
import { SESSION_STORAGE_KEY, useAuthStore } from '../src/stores/auth.js';
import { useOrderDetailStore } from '../src/stores/orderDetail.js';
import { useOrdersStore } from '../src/stores/orders.js';
import { downloadFile } from '../src/utils/download.js';

// jsdom cannot save files; the download helper has its own tests (download.spec.js).
vi.mock('../src/utils/download.js', () => ({ downloadFile: vi.fn() }));

const EXPORT_FILENAME = 'production-orders-2026-12-05.csv';

const ORDER_ROW = Object.freeze({
  id: 7,
  order_number: 'PO-2026-1007',
  product_name: 'Gear Hub',
  sku: 'SKU-GEAR',
  quantity: 120,
  completed_quantity: 30,
  remaining_quantity: 90,
  progress_percent: 25,
  workstation: 'Assembly Bay 1',
  priority_tier: 'urgent',
  due_date: '2026-12-10',
  days_until_due: 8,
  is_overdue: false,
  status: 'in_progress',
  priority_score: 85,
  priority_band: 'critical',
  notes: '',
  started_at: '2026-12-01T08:00:00.000Z',
  completed_at: null,
  created_at: '2026-11-30T09:00:00.000Z',
  updated_at: '2026-12-01T08:00:00.000Z',
});

const ORDER_DETAIL = Object.freeze({
  ...ORDER_ROW,
  priority_breakdown: {
    raw_score: 85,
    note: null,
    factors: [
      { factor: 'tier', label: 'Priority tier', points: 65, explanation: 'Urgent tier adds 65 points.' },
      { factor: 'status', label: 'Status', points: 5, explanation: 'In progress adds 5 points.' },
    ],
  },
});

const ORDER_HISTORY = Object.freeze([
  {
    id: 1,
    order_id: 7,
    event_type: 'created',
    actor: 'planner',
    details: { order_number: 'PO-2026-1007', quantity: 120, priority_tier: 'urgent', due_date: '2026-12-10' },
    created_at: '2026-11-30T09:00:00.000Z',
  },
]);

const BOARD_WITH_ORDER = Object.freeze({
  orders: [ORDER_ROW],
  summary: {
    total: 1,
    filteredTotal: 1,
    activeCount: 1,
    overdueCount: 0,
    dueSoonCount: 0,
    averagePriorityScore: 85,
    byStatus: { pending: 0, in_progress: 1, on_hold: 0, completed: 0, cancelled: 0 },
    attention: {
      count: 1,
      orders: [
        {
          id: 7,
          order_number: 'PO-2026-1007',
          product_name: 'Gear Hub',
          status: 'in_progress',
          due_date: '2026-12-10',
          days_until_due: 8,
          priority_score: 85,
          priority_band: 'critical',
          progress_percent: 25,
          reasons: ['critical'],
        },
      ],
    },
    production: {
      plannedUnits: 120,
      completedUnits: 30,
      remainingUnits: 90,
      completionPercent: 25,
      byWorkstation: [{ workstation: 'Assembly Bay 1', plannedUnits: 120, completedUnits: 30, orderCount: 1 }],
    },
  },
  pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
});

function csvResponse(filename) {
  const headers = {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${filename}"`,
  };
  return {
    status: 200,
    ok: true,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    blob: async () => new Blob(['Order number\r\n'], { type: 'text/csv' }),
  };
}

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
  let exportResponse;
  let fetchMock;

  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(downloadFile).mockClear();
    ordersResponse = () => jsonResponse(200, EMPTY_BOARD);
    exportResponse = () => csvResponse(EXPORT_FILENAME);
    fetchMock = vi.fn(async (url) => {
      if (url.startsWith('/api/orders/export.csv')) {
        return exportResponse();
      }
      const orderPath = /^\/api\/orders\/(\d+)(\/activity)?$/.exec(url);
      if (orderPath) {
        return orderPath[2] ? jsonResponse(200, { activity: ORDER_HISTORY }) : jsonResponse(200, { order: ORDER_DETAIL });
      }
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

  it('filters the list by due date from the summary cards and the toolbar', async () => {
    await startApp();
    await signIn();
    const dueSelect = () => wrapper.get('[data-testid="due-filter"]');
    const card = (key) => wrapper.get(`[data-testid="kpi-${key}"]`);

    await card('overdue').trigger('click');
    await flushPromises();

    expect(orderRequests().at(-1)[0]).toContain('due=overdue');
    expect(dueSelect().element.value).toBe('overdue');
    expect(card('overdue').classes()).toContain('kpi-card--selected');

    await dueSelect().setValue('due_soon');
    await flushPromises();

    expect(orderRequests().at(-1)[0]).toContain('due=due_soon');
    expect(card('due_soon').classes()).toContain('kpi-card--selected');
    expect(card('overdue').classes()).not.toContain('kpi-card--selected');

    await card('due_soon').trigger('click');
    await flushPromises();

    expect(orderRequests().at(-1)[0]).not.toContain('due=');
    expect(dueSelect().element.value).toBe('all');
  });

  describe('order details', () => {
    const panel = () => wrapper.find('[data-testid="order-detail-panel"]');

    beforeEach(() => {
      ordersResponse = () => jsonResponse(200, BOARD_WITH_ORDER);
    });

    it('opens an order from the table in a detail panel, and closes it', async () => {
      await startApp();
      await signIn();
      expect(panel().exists()).toBe(false);

      await wrapper.get('[data-testid="open-order"]').trigger('click');
      await flushPromises();

      expect(panel().get('h2').text()).toBe('Order PO-2026-1007');
      const urls = fetchMock.mock.calls.map(([url]) => url);
      expect(urls).toEqual(expect.arrayContaining(['/api/orders/7', '/api/orders/7/activity']));

      await panel().get('[data-testid="close-panel"]').trigger('click');
      await flushPromises();

      expect(panel().exists()).toBe(false);
    });

    it('opens an order that needs attention from the production insights', async () => {
      await startApp();
      await signIn();
      expect(wrapper.get('#insights-heading').text()).toBe('Production insights');

      await wrapper.get('[data-testid="attention-item"] button').trigger('click');
      await flushPromises();

      expect(panel().get('h2').text()).toBe('Order PO-2026-1007');
    });

    it('forgets the open order when the session ends', async () => {
      await startApp();
      await signIn();
      await wrapper.get('[data-testid="open-order"]').trigger('click');
      await flushPromises();
      expect(panel().exists()).toBe(true);

      useAuthStore(pinia).logout();
      await flushPromises();

      expect(useOrderDetailStore(pinia).isOpen).toBe(false);

      await signIn();

      expect(isShowingDashboard()).toBe(true);
      expect(panel().exists()).toBe(false);
    });
  });

  it('downloads the orders that match the current filters as a CSV file', async () => {
    await startApp();
    await signIn();
    await wrapper.get('[data-testid="kpi-overdue"]').trigger('click');
    await flushPromises();
    let finishExport;
    exportResponse = () =>
      new Promise((resolve) => {
        finishExport = () => resolve(csvResponse(EXPORT_FILENAME));
      });
    const exportButton = () => wrapper.get('[data-testid="export-csv"]');
    expect(exportButton().text()).toBe('Export CSV');

    await exportButton().trigger('click');
    await flushPromises();

    expect(exportButton().attributes('disabled')).toBeDefined();
    expect(exportButton().text()).toBe('Exporting...');
    const [exportUrl, exportInit] = fetchMock.mock.calls.find(([url]) => url.startsWith('/api/orders/export.csv'));
    expect(exportUrl).toContain('due=overdue');
    expect(exportUrl).not.toContain('page=');
    expect(exportInit.headers.Accept).toBe('text/csv');
    expect(exportInit.headers.Authorization).toBe('Bearer issued.jwt.token');

    finishExport();
    await flushPromises();

    expect(downloadFile).toHaveBeenCalledWith(expect.any(Blob), EXPORT_FILENAME);
    expect(wrapper.get('[data-testid="notice"]').text()).toBe(`Downloaded ${EXPORT_FILENAME}.`);
    expect(exportButton().attributes('disabled')).toBeUndefined();
  });
});
