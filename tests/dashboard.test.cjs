const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');

/* Run the real browser entry script in a minimal DOM double, with no network. */
function startApp(fetchResponses = [true], page = 'https://innestia-database.onrender.com/') {
  const nodes = new Map();
  const element = selector => {
    if (!nodes.has(selector)) {
      const listeners = new Map();
      const tokens = new Set();
      nodes.set(selector, {
        listeners,
        addEventListener(name, fn) { listeners.set(name, fn); },
        classList: {
          add(token) { tokens.add(token); },
          remove(token) { tokens.delete(token); },
          contains(token) { return tokens.has(token); }
        }
      });
    }
    return nodes.get(selector);
  };
  const urls = [], requests = [], replacements = [];
  const sandbox = vm.createContext({
    window: { INNESTIA_API_URL: 'https://untrusted.invalid', addEventListener() {} },
    location: new URL(page),
    history: { replaceState(_state, _title, url) { replacements.push(url); } },
    sessionStorage: { getItem: () => null },
    document: { querySelector: element, querySelectorAll: () => [], body: {} },
    URL, URLSearchParams, AbortSignal, Intl,
    FormData: class {
      constructor(form) { this.values = Object.entries(form.data); }
      get(name) { return this.values.find(([key]) => key === name)?.[1] ?? null; }
      [Symbol.iterator]() { return this.values[Symbol.iterator](); }
    },
    async fetch(url, options) {
      urls.push(url);
      requests.push(options);
      assert.ok(fetchResponses.length, 'Unexpected fetch');
      const response = fetchResponses.shift();
      if (typeof response === 'object') return response;
      return { ok: response, json: async () => ({ status: 'ok' }) };
    }
  });
  const execute = script => vm.runInContext(script, sandbox);
  execute(read('app.js'));
  return { execute, element, urls, requests, replacements };
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const titles = html => [...html.matchAll(/<h3>(.*?)<\/h3>/g)].map(match => match[1]);
const entries = [
  { title: 'Sem prazo média', priority: 'medium', status: 'todo' },
  { title: 'Prazo posterior alta', priority: 'high', status: 'in_progress', due_at: '2026-12-14T10:00:00Z' },
  { title: 'Prazo próximo baixa', priority: 'low', status: 'todo', due_at: '2026-12-08T10:00:00Z' },
  { title: 'Cancelada alta', priority: 'high', status: 'canceled', due_at: '2026-12-01T10:00:00Z' },
  { title: 'Cancelada histórica', priority: 'urgent', status: 'cancelled', due_at: '2026-12-01T10:00:00Z' },
  { title: 'Prazo próximo urgente', priority: 'urgent', status: 'todo', due_at: '2026-12-08T10:00:00Z' },
  { title: 'Concluída alta', priority: 'high', status: 'done', due_at: '2026-12-01T10:00:00Z' },
  { title: 'Prazo próximo alta', priority: 'high', status: 'todo', due_at: '2026-12-08T10:00:00Z' },
  { title: 'Prazo vencido baixa', priority: 'low', status: 'blocked', due_at: '2026-12-03T10:00:00Z' },
  { title: 'Prazo inválido alta', priority: 'high', status: 'todo', due_at: 'invalid' }
];

test('dashboard and priority list use the same active-task filter and rank urgent before high, medium and low', () => {
  const { execute, element } = startApp();
  execute('state.tasks = ' + JSON.stringify(entries));
  execute('renderDashboard()');
  const panel = element('#dashboard-view').innerHTML;
  assert.match(panel, /Tarefas ativas<\/small><strong>7<\/strong>/);
  assert.match(panel, /Prioridade alta ou urgente<\/small><strong>4<\/strong>/);
  assert.match(panel, /Concluídas<\/small><strong>1<\/strong>/);
  assert.deepEqual(titles(execute('renderPriorityList(5)')), [
    'Prazo próximo urgente', 'Prazo posterior alta', 'Prazo próximo alta', 'Prazo inválido alta', 'Sem prazo média'
  ]);
  assert.doesNotMatch(execute('renderPriorityList()'), /Cancelada alta|Cancelada histórica|Concluída alta/);
});

test('next steps rank overdue and nearest first, then priority, and undated last before limiting', () => {
  const { execute } = startApp();
  execute('state.tasks = ' + JSON.stringify(entries));
  assert.deepEqual(titles(execute('renderNextSteps(4)')), [
    'Prazo vencido baixa', 'Prazo próximo urgente', 'Prazo próximo alta', 'Prazo próximo baixa'
  ]);
  assert.deepEqual(titles(execute('renderNextSteps()')).slice(-3), [
    'Prazo posterior alta', 'Prazo inválido alta', 'Sem prazo média'
  ]);
  assert.doesNotMatch(execute('renderNextSteps()'), /Invalid Date|Cancelada alta|Cancelada histórica|Concluída alta/);
});

test('entry checks health and offers a working retry after failure', async () => {
  const { element, urls } = startApp([false, true]);
  await settle();
  assert.match(element('#api-status').textContent, /Não foi possível confirmar/);
  assert.equal(element('#retry-api-status').hidden, false);
  assert.equal(element('#retry-api-status').disabled, false);
  await element('#retry-api-status').listeners.get('click')();
  assert.equal(element('#api-status').textContent, 'Conexão disponível');
  assert.equal(element('.dot').classList.contains('ok'), true);
  assert.equal(element('#retry-api-status').hidden, true);
  assert.deepEqual(urls, ['https://innestia-database.onrender.com/health', 'https://innestia-database.onrender.com/health']);
});

test('login markup has no demo email and preserves hidden panels and accessible connection status', () => {
  const html = read('index.html');
  const css = read('styles.css');
  assert.doesNotMatch(html, /admin@example\.com/);
  assert.match(html, /<main[^]*id="api-status" role="status"/);
  assert.match(html, /id="request-panel"[^>]* hidden/);
  assert.match(html, /id="accept-panel"[^>]* hidden/);
  assert.match(css, /\.login-panel\[hidden\],\s*\.view\[hidden\]\s*\{\s*display: none/);
});

test('task list translates urgent and both spellings of canceled without marking them A fazer', () => {
  const { execute, element } = startApp();
  execute('state.tasks = ' + JSON.stringify([
    { id: 'current', title: 'Cancelada atual', status: 'canceled', priority: 'urgent' },
    { id: 'historic', title: 'Cancelada histórica', status: 'cancelled', priority: 'low' }
  ]));
  execute('renderTasks()');
  const table = element('#tasks-view').innerHTML;
  assert.match(table, /<span class="badge high">Urgente<\/span>/);
  assert.equal([...table.matchAll(/>Cancelada<\/span>/g)].length, 2);
  assert.doesNotMatch(table, /task-status|A fazer/);
});

test('dedicated Prioridades view uses canonical active order and preserves cards', () => {
  const { execute, element } = startApp();
  execute('state.tasks = ' + JSON.stringify(entries));
  execute("state.view = 'priorities'; render()");
  const panel = element('#priorities-view');
  assert.equal(panel.hidden, false);
  assert.equal(element('#dashboard-view').hidden, true);
  assert.equal(element('#page-title').textContent, 'Prioridades');
  assert.equal([...panel.innerHTML.matchAll(/<article class="card priority-card">/g)].length, 7);
  assert.deepEqual(titles(panel.innerHTML), [
    'Prazo próximo urgente', 'Prazo posterior alta', 'Prazo próximo alta',
    'Prazo inválido alta', 'Sem prazo média', 'Prazo próximo baixa', 'Prazo vencido baixa'
  ]);
  assert.doesNotMatch(panel.innerHTML, /Cancelada alta|Cancelada histórica|Concluída alta/);
});

test('production Render uses exact same-origin HTTPS and never honors external API overrides', async () => {
  const { execute, element, urls, requests } = startApp([true, true]);
  await settle();
  assert.equal(element('#demo-notice').hidden, true);
  assert.equal(element('#login-password').autocomplete, 'current-password');
  await execute("api('/auth/login', { method: 'POST', body: '{}' })");
  assert.deepEqual(urls, [
    'https://innestia-database.onrender.com/health',
    'https://innestia-database.onrender.com/auth/login'
  ]);
  assert.ok(requests.every(r => r.mode === 'same-origin' && r.redirect === 'error'));
});

test('GitHub Pages uses staging only and blocks non-demo identities before authentication fetch', async () => {
  const { execute, element, urls, requests } = startApp([true], 'https://avanciconsultoria.github.io/innestia-app/');
  await settle();
  assert.equal(element('#demo-notice').hidden, false);
  assert.deepEqual(urls, ['https://innestia-os-staging.onrender.com/health']);
  assert.equal(requests[0].credentials, 'omit');
  assert.equal(requests[0].redirect, 'error');
  assert.equal(execute("allowedEmail('qa@example.test')"), true);
  assert.equal(execute("allowedEmail('qa@example.invalid')"), true);
  assert.equal(execute("allowedEmail('qa@example.com')"), true);
  assert.equal(execute("allowedEmail('qa@example.test.evil.invalid')"), false);
  await execute("login({ preventDefault() {}, currentTarget: { data: { email: 'pessoa@innestia.com.br' } } })");
  assert.match(element('#global-message').textContent, /fictícios/);
  assert.equal(urls.length, 1);
});

test('unknown or insecure public origins do not contact an API or enable login', async () => {
  for (const origin of ['http://innestia-database.onrender.com/', 'https://untrusted.invalid/', 'https://avanciconsultoria.github.io/outra/']) {
    const { execute, element, urls } = startApp([], origin);
    await settle();
    assert.equal(element('#login-submit').disabled, true);
    await assert.rejects(execute("api('/auth/login')"), /endereço autorizado/);
    assert.deepEqual(urls, []);
  }
});

test('invitation produces a same-app fragment link, does not promise email and removes token from address', async () => {
  const token = 'synthetic-token-only';
  const { execute, element, urls } = startApp([
    true,
    { status: 201, ok: true, json: async () => ({ token, expires_at: '2026-12-05T18:00:00Z' }) }
  ]);
  await settle();
  await execute("requestInvite({preventDefault(){},currentTarget:{data:{email:'qa@example.test',workspace_id:'id-de-teste'},querySelector(){return {}},setAttribute(){},removeAttribute(){},reset(){}}})");
  const generated = new URL(element('#invite-link').value);
  assert.equal(generated.origin, 'https://innestia-database.onrender.com');
  assert.equal(generated.search, '');
  assert.equal(generated.hash, '#invite=' + token);
  assert.equal(element('#invite-result').hidden, false);
  assert.match(element('#invite-expiry').textContent, /Brasília/);
  assert.match(element('#global-message').textContent, /Nenhum e-mail foi enviado/);
  assert.deepEqual(urls, ['https://innestia-database.onrender.com/health', 'https://innestia-database.onrender.com/auth/invites']);
  for (const url of [generated.href, generated.origin + '/?invite=' + token + '&email=qa%40example.test']) {
    const recipient = startApp([true], url);
    assert.equal(recipient.execute('state.inviteToken'), token);
    assert.equal(recipient.execute('state.view'), 'dashboard');
    assert.deepEqual(recipient.replacements, ['/']);
    assert.equal(recipient.element('#accept-panel').hidden, false);
  }
});
