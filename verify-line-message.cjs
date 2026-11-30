// Googleへの通信・予約シートへの書き込みを行わない動作検証。
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const data = {
  representativeName: 'テスト太郎',
  guestCount: '3名',
  firstDateTime: '2026/10/24（土）18:00',
  secondDateTime: '',
  thirdDateTime: '',
  note: '全員初心者です。',
  lineUserId: 'PRIVATE_USER_ID',
  lineDisplayName: 'PRIVATE_PROFILE'
};

async function setup(options = {}) {
  const elements = new Map();
  const events = [];
  let posts = 0;
  let sends = 0;
  let permissionState = options.permission || 'granted';

  function node(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        hidden: true,
        checked: false,
        disabled: false,
        value: '',
        textContent: '',
        handlers: {},
        classList: { add() {}, remove() {} },
        addEventListener(name, fn) { this.handlers[name] = fn; },
        focus() {},
        select() {},
        setSelectionRange() {}
      });
    }
    return elements.get(id);
  }

  const sdk = {
    init: async () => {},
    isLoggedIn: () => true,
    getProfile: async () => ({ userId: 'u', displayName: 'n' }),
    isInClient: () => options.client !== false,
    getContext: () => ({ type: options.type || 'utou' }),
    permission: {
      query: async () => ({ state: permissionState }),
      requestAll: async () => {
        if (!options.requestFails) permissionState = 'granted';
      },
      request: async () => {
        if (!options.requestFails) permissionState = 'granted';
      }
    },
    sendMessages: async messages => {
      sends += 1;
      events.push('line');
      if (options.lineError) throw new Error('line');
      if (options.hang) return new Promise(() => {});
      assert.equal(messages.length, 2);
      assert.equal(messages[0].type, 'text');
      assert.equal(messages[0].text, '体験会予約申し込み');
      assert.equal(messages[1].type, 'flex');
      assert.equal(messages[1].altText, '体験会予約申し込み');
      assert.equal(messages[1].contents.type, 'bubble');
      assert.equal(messages[1].contents.body.contents[0].contents[1].text, 'テスト太郎');
    }
  };

  const context = vm.createContext({
    document: { getElementById: node },
    liff: sdk,
    window: { scrollTo() {} },
    console: { error() {} },
    navigator: { clipboard: { writeText: async () => {} } },
    alert() {},
    setTimeout: (fn, ms) => setTimeout(fn, options.hang ? 0 : ms),
    clearTimeout,
    fetch: async () => {
      posts += 1;
      events.push('save');
      return { ok: true, json: async () => ({ success: !options.apiError }) };
    }
  });

  vm.runInContext(source, context);
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext('reservationData=' + JSON.stringify(data), context);
  return {
    context,
    node,
    events,
    submit: () => node('submitButton').handlers.click(),
    posts: () => posts,
    sends: () => sends
  };
}

(async () => {
  let s = await setup();
  await Promise.all([s.submit(), s.submit()]);
  assert.equal(s.posts(), 1);
  assert.equal(s.sends(), 1);
  assert.deepEqual(s.events, ['line', 'save']);
  assert.match(s.node('lineMessageStatus').textContent, /送信しました/);
  assert.equal(s.node('submitButton').disabled, true);

  s = await setup({ apiError: true });
  await s.submit();
  assert.equal(s.sends(), 1);
  assert.equal(s.posts(), 1);
  assert.match(s.node('confirmError').textContent, /送信に失敗/);
  assert.equal(s.node('submitButton').disabled, false);

  for (const option of [
    { client: false },
    { type: 'group' },
    { type: 'external' },
    { permission: 'unavailable', requestFails: true }
  ]) {
    s = await setup(option);
    await s.submit();
    assert.equal(s.posts(), 0);
    assert.equal(s.sends(), 0);
    assert.equal(s.node('submitButton').disabled, false);
  }

  for (const option of [{ lineError: true }, { hang: true }]) {
    s = await setup(option);
    await s.submit();
    assert.equal(s.posts(), 0);
    assert.equal(s.sends(), 1);
    assert.match(s.node('confirmError').textContent, /LINE通知の送信に失敗/);
    assert.equal(s.node('submitButton').disabled, false);
  }

  s = await setup({ permission: 'prompt' });
  await s.submit();
  assert.equal(s.sends(), 1);
  assert.equal(s.posts(), 1);

  const text = vm.runInContext(
    'buildReservationLineMessage(' + JSON.stringify({ ...data, note: '長'.repeat(20000) }) + ')',
    s.context
  );
  assert.equal(text, '体験会予約申し込み');
  console.log('PASS: 求人フォームと同じテキスト→Flex順、公式LINE 1対1トーク・権限必須、LINE失敗時は予約保存しない、二重クリック防止、送信成功後のみ予約完了');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
