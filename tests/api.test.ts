import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { myStatus } from '../src/data/api';
import { serverNow } from '../src/lib/server-clock';

const { rpc, storageFrom, createSignedUrls } = vi.hoisted(() => ({
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  createSignedUrls: vi.fn(),
}));

vi.mock('../src/data/supabase-client', () => ({
  supabase: { rpc, storage: { from: storageFrom } },
}));
vi.mock('expo-file-system', () => ({ File: vi.fn() }));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));

describe('myStatus', () => {
  const now = 1_800_000_000_000;
  const live = { note: 'Still here', startedAt: now, expiresAt: now + 3_600_000 };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    storageFrom.mockReturnValue({ createSignedUrls });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('treats a pending request to a hidden recipient as no outgoing request', async () => {
    rpc.mockResolvedValue({
      data: {
        now: now + 10_000,
        live,
        chatId: 'existing-chat',
        outgoing: { id: 'pending-request', expiresAt: now + 300_000, to: null },
      },
      error: null,
    });

    await expect(myStatus()).resolves.toEqual({ live, chatId: 'existing-chat', outgoing: null });
    expect(rpc).toHaveBeenCalledWith('my_status');
    expect(storageFrom).not.toHaveBeenCalled();
    expect(serverNow()).toBe(now + 10_000);
  });

  it('maps a visible recipient and signs their profile photos', async () => {
    const to = {
      id: 'visible-person',
      firstName: 'Ada',
      lastInitial: 'T',
      gender: null,
      intro: 'Here to chat.',
      interests: ['Coffee', 'Books', 'Music'],
      photoPath: 'visible-person/profile.jpg',
      photoPaths: ['visible-person/gallery.jpg'],
      note: 'At the café',
    };
    const outgoing = { id: 'visible-request', expiresAt: now + 300_000, to };
    rpc.mockResolvedValue({ data: { now, live, chatId: null, outgoing }, error: null });
    createSignedUrls.mockResolvedValue({
      data: [
        { path: to.photoPath, signedUrl: 'https://photos.example/profile' },
        { path: 'visible-person/profile-small.jpg', signedUrl: 'https://photos.example/thumb' },
      ],
      error: null,
    });

    await expect(myStatus()).resolves.toEqual({
      live,
      chatId: null,
      outgoing: {
        id: outgoing.id,
        expiresAt: outgoing.expiresAt,
        to: {
          id: to.id,
          firstName: to.firstName,
          lastInitial: to.lastInitial,
          gender: to.gender,
          intro: to.intro,
          interests: to.interests,
          photoUri: 'https://photos.example/profile',
          thumbUri: 'https://photos.example/thumb',
          photos: [],
          photoPaths: to.photoPaths,
          note: to.note,
        },
      },
    });
    expect(storageFrom).toHaveBeenCalledWith('photos');
    expect(createSignedUrls).toHaveBeenCalledWith(
      [to.photoPath, 'visible-person/profile-small.jpg'],
      expect.any(Number),
    );
  });

  it.each([null, { live: null, chatId: null, outgoing: null }])('handles an empty status: %j', async (data) => {
    rpc.mockResolvedValue({ data, error: null });

    await expect(myStatus()).resolves.toEqual({ live: null, chatId: null, outgoing: null });
    expect(storageFrom).not.toHaveBeenCalled();
  });
});
