// Run the real profile calls in src/data/api.ts against a fake Supabase client, and check how a
// profile's photo list and prompts are read and saved: the main photo first, older rows that kept
// the profile picture apart, the small avatar copy of a new main photo, and the refusals.
/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { beforeEach, test } = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');

let row; // the signed-in person's profiles row, or null
let stored; // file paths in their photo folder
let writes; // what reached the fake backend, in order
let refusal; // an error the next profile write returns

const signed = (file) => `https://yap.test/storage/v1/object/sign/photos/${file}?token=t`;

const supabase = {
  removeAllChannels: async () => {},
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
  from: (table) => {
    assert.equal(table, 'profiles');
    return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: (fields) => ({
        eq: async () => {
          writes.push({ update: fields });
          if (refusal) return { error: refusal };
          row = { ...row, ...fields };
          return { error: null };
        },
      }),
      insert: async (fields) => {
        writes.push({ insert: fields });
        row = { status: 'active', ...fields };
        return { error: null };
      },
    };
  },
  storage: {
    from: () => ({
      createSignedUrls: async (paths) => ({
        data: paths.map((file) => ({ path: file, signedUrl: signed(file) })),
        error: null,
      }),
      list: async (folder) => ({
        data: stored.filter((file) => file.startsWith(`${folder}/`)).map((file) => ({ id: file, name: file.slice(folder.length + 1) })),
        error: null,
      }),
      upload: async (file) => {
        writes.push({ upload: file });
        stored.push(file);
        return { error: null };
      },
      remove: async (files) => {
        writes.push({ remove: files });
        stored = stored.filter((file) => !files.includes(file));
        return { error: null };
      },
    }),
  },
};

class FakeFile {
  constructor(...parts) {
    this.uri = parts.join('/');
  }
  bytes() {
    return new Uint8Array(10);
  }
  delete() {
    writes.push({ deleteLocal: this.uri });
  }
  static async downloadFileAsync(url, destination) {
    writes.push({ download: url });
    return destination;
  }
}

const mocks = {
  './supabase-client': { supabase },
  '@supabase/supabase-js': { isAuthRetryableFetchError: () => false },
  'expo-file-system': { File: FakeFile, Paths: { cache: 'file:///cache' } },
  'expo-image-manipulator': {
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: {
      manipulate: () => ({
        renderAsync: async () => ({ width: 100, height: 100, saveAsync: async () => ({ uri: 'file:///encoded.jpg' }) }),
      }),
    },
  },
  '@/lib/server-clock': { serverNow: () => Date.now(), syncServerClock() {} },
  '@/config/links': { SUPPORT_EMAIL: 'support@yap.test' },
};

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const localRequire = (id) => {
    if (mocks[id]) return mocks[id];
    let target = null;
    if (id.startsWith('./')) target = path.join(path.dirname(file), id.slice(2));
    if (id.startsWith('@/')) target = path.join(root, 'src', id.slice(2));
    // eslint-disable-next-line security/detect-non-literal-require
    if (!target) return require(id);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return load(fs.existsSync(`${target}.tsx`) ? `${target}.tsx` : `${target}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(localRequire, module, module.exports);
  return module.exports;
}
const api = load(path.join(root, 'src/data/api.ts'));

function profileRow(overrides) {
  return {
    id: 'u1',
    first_name: 'Sam',
    last_name: null,
    gender: 'woman',
    show_gender: true,
    intro: 'Hi.',
    interests: ['Art', 'Coffee', 'Books'],
    prompts: [],
    photo_path: 'u1/main.jpg',
    photo_paths: ['u1/main.jpg', 'u1/a.jpg', 'u1/b.jpg'],
    is_adult: true,
    status: 'active',
    ...overrides,
  };
}

function values(overrides) {
  return {
    firstName: 'Sam',
    lastName: '',
    gender: 'woman',
    showGender: true,
    intro: 'Hi.',
    interests: ['Art', 'Coffee', 'Books'],
    prompts: [],
    photos: [],
    isAdult: true,
    ...overrides,
  };
}

beforeEach(() => {
  api.forgetSession?.();
  row = null;
  stored = [];
  writes = [];
  refusal = null;
});

test('a profile reads as one photo list, main first, without repeating the main photo', async () => {
  row = profileRow();
  const profile = await api.fetchMyProfile();
  assert.deepEqual(profile.photos, ['u1/main.jpg', 'u1/a.jpg', 'u1/b.jpg'].map(signed));
  assert.equal('photoUri' in profile, false);
});

test('a row from before the photo list, with the profile picture apart, reads with it first', async () => {
  row = profileRow({ photo_path: 'u1/picture.jpg', photo_paths: ['u1/a.jpg', 'u1/b.jpg'] });
  const profile = await api.fetchMyProfile();
  assert.deepEqual(profile.photos, ['u1/picture.jpg', 'u1/a.jpg', 'u1/b.jpg'].map(signed));
});

test('prompts read in order, leaving out ones this build cannot show', async () => {
  row = profileRow({
    prompts: [
      { prompt: 'ask-me-about', answer: 'Film cameras.' },
      { prompt: 'from-a-newer-app', answer: 'Hidden.' },
      { prompt: 'say-hi-if', answer: 42 },
      'not an answer',
      { prompt: 'go-to-spot', answer: 'The library café.' },
    ],
  });
  const profile = await api.fetchMyProfile();
  assert.deepEqual(profile.prompts, [
    { prompt: 'ask-me-about', answer: 'Film cameras.' },
    { prompt: 'go-to-spot', answer: 'The library café.' },
  ]);
});

test('a new profile uploads its photos, the first with the small avatar copy, and saves prompts', async () => {
  const prompts = [{ prompt: 'ask-me-about', answer: 'Film cameras.' }];
  await api.saveProfile(values({ prompts, photos: ['file:///1.jpg', 'file:///2.jpg', 'file:///3.jpg'] }));
  const uploads = writes.filter((write) => write.upload).map((write) => write.upload);
  assert.equal(uploads.length, 4, '3 photos and one small copy');
  assert.match(uploads[0], /^u1\/photo0-\d+\.jpg$/);
  assert.equal(uploads[1], uploads[0].replace('.jpg', '-small.jpg'), 'the small copy is of the main photo');
  const insert = writes.find((write) => write.insert).insert;
  assert.equal(insert.photo_path, uploads[0], 'photo_path is the main photo');
  assert.deepEqual(insert.photo_paths, [uploads[0], uploads[2], uploads[3]]);
  assert.deepEqual(insert.prompts, prompts);
  assert.equal(writes.some((write) => write.download), false);
});

test('making a stored photo main saves it first and makes its small copy once', async () => {
  row = profileRow();
  stored = ['u1/main.jpg', 'u1/main-small.jpg', 'u1/a.jpg', 'u1/b.jpg'];
  const photos = ['u1/b.jpg', 'u1/main.jpg', 'u1/a.jpg'].map(signed);
  await api.saveProfile(values({ photos }));

  const update = writes.find((write) => write.update).update;
  assert.equal(update.photo_path, 'u1/b.jpg');
  assert.deepEqual(update.photo_paths, ['u1/b.jpg', 'u1/main.jpg', 'u1/a.jpg']);
  assert.deepEqual(
    writes.filter((write) => write.download || write.upload).map((write) => write.download ?? write.upload),
    [signed('u1/b.jpg'), 'u1/b-small.jpg'],
    'no photo is uploaded again, only the new small copy',
  );
  assert.match(writes.find((write) => write.deleteLocal).deleteLocal, /^file:\/\/\/cache\/main-\d+\.jpg$/, 'the download is deleted');
  assert.ok(stored.includes('u1/b-small.jpg'));
  assert.ok(!stored.includes('u1/main-small.jpg'), 'the old main photo\'s small copy is tidied away');

  writes = [];
  await api.saveProfile(values({ photos }));
  assert.equal(writes.some((write) => write.download || write.upload), false, 'the second save finds the small copy');
});

test('a removed photo is tidied out of storage after the save', async () => {
  row = profileRow();
  stored = ['u1/main.jpg', 'u1/main-small.jpg', 'u1/a.jpg', 'u1/b.jpg'];
  await api.saveProfile(values({ photos: ['u1/main.jpg', 'u1/a.jpg'].map(signed) }));
  assert.deepEqual(writes.find((write) => write.update).update.photo_paths, ['u1/main.jpg', 'u1/a.jpg']);
  assert.deepEqual(stored.sort(), ['u1/a.jpg', 'u1/main-small.jpg', 'u1/main.jpg']);
});

test('the server\'s photo and prompt refusals read as sentences', async () => {
  row = profileRow();
  stored = ['u1/main.jpg', 'u1/main-small.jpg', 'u1/a.jpg', 'u1/b.jpg'];
  const photos = ['u1/main.jpg', 'u1/a.jpg', 'u1/b.jpg'].map(signed);
  refusal = { message: 'too many photos' };
  await assert.rejects(api.saveProfile(values({ photos })), { message: 'You can have up to 6 photos. Remove one and try again.' });
  refusal = { code: '23514', message: 'new row violates check constraint "profiles_prompts_valid"' };
  await assert.rejects(api.saveProfile(values({ photos })), {
    message: 'Each prompt needs an answer of up to 150 characters, without special characters.',
  });
  await assert.rejects(api.saveProfile(values({ photos: [] })), { message: 'A main photo is required.' });
});
