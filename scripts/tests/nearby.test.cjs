// Render the real Nearby tab with the store, list and platform pieces stubbed.
// Checks that being live reads the same way here as on Go live: the live red, and the word "live".
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { beforeEach, test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
let state;
let people;

const flatten = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style || {});

// Keep the colours on the markup so the tests can check them.
function box({ children, style, accessibilityLabel }) {
  const { color, backgroundColor } = flatten(style);
  return React.createElement(
    'div',
    { 'data-color': color, 'data-bg': backgroundColor, 'aria-label': accessibilityLabel },
    children,
  );
}

const asElement = (node) => (typeof node === 'function' ? React.createElement(node) : node);

const mocks = {
  'react-native': {
    View: box,
    Text: box,
    StyleSheet: { create: (styles) => styles },
    useColorScheme: () => 'light',
    // Only the header and the empty state matter here.
    FlatList: ({ ListHeaderComponent, ListEmptyComponent, data }) =>
      React.createElement('div', null, asElement(ListHeaderComponent), data.length === 0 && asElement(ListEmptyComponent)),
    RefreshControl: () => null,
  },
  'react-native-safe-area-context': { SafeAreaView: box },
  '@expo/vector-icons/Ionicons': () => null,
  'expo-router': { router: { push() {}, navigate() {} } },
  '@/state/store': { useStore: (select) => select(state), clearOutgoing() {} },
  '@/hooks/use-countdown': { useCountdown: () => 30 * 60_000 },
  '@/hooks/use-nearby': { useNearby: () => ({ people, refreshing: false, refresh() {} }) },
  '@/components/chat/active-chat-bar': { ActiveChatBar: () => null },
  '@/components/profile/person-card': { PersonCard: () => null, PersonCardSkeleton: () => null },
  '@/components/ui/empty-state': {
    EmptyState: ({ title, body, children }) => React.createElement('section', null, title, ' ', body, children),
  },
  '@/components/ui/button': { Button: ({ label }) => React.createElement('button', null, label) },
  '@/components/ui/card': { Card: box },
  '@/components/ui/info-note': { InfoNote: box },
};

// TypeScript and @/ imports in this Expo project normally run through Metro.
// This small adapter lets Node render the same source without changing production bundling.
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    // Node's module loader supplies the path of a source file it is requiring.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (Object.hasOwn(mocks, request)) return mocks[request];
  if (request.startsWith('@/')) request = path.join(root, 'src', request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};

const { palette } = require('../../src/theme/tokens');
const Nearby = require('../../src/app/(app)/(tabs)/nearby').default;
const render = () => renderToStaticMarkup(React.createElement(Nearby));

beforeEach(() => {
  state = { availability: { expiresAt: Date.now() + 30 * 60_000 }, outgoing: null };
  people = [];
});

test('the live status on Nearby uses the live red, like Go live', () => {
  const html = render();
  const colors = palette.light;
  assert.match(html, new RegExp(`data-bg="${colors.live}"`), 'the dot is the live red');
  assert.match(html, new RegExp(`data-color="${colors.liveText}">You(&#x27;|')re live, 30 min left<`));
  assert.doesNotMatch(html, new RegExp(`data-bg="${colors.green}"`), 'nothing about being live is green');
});

test('Nearby talks about being live, not green', () => {
  const empty = render();
  assert.match(empty, /Nobody else is live here yet/);

  state.availability = null;
  const notLive = render();
  assert.match(notLive, /Once you(&#x27;|')re live, everyone nearby/);

  for (const html of [empty, notLive]) assert.doesNotMatch(html, /green/i);
});
