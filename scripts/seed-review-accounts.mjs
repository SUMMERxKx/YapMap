// Run from the repository root after applying migrations. Secrets come only from the environment.
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

// Slots 1 and 2 are the Apple review pair; slots 3 and 4 are the Google Play review pair.
const passwords = {
  1: process.env.YAP_REVIEW_PASSWORD_1,
  2: process.env.YAP_REVIEW_PASSWORD_2,
  3: process.env.YAP_REVIEW_PASSWORD_3,
  4: process.env.YAP_REVIEW_PASSWORD_4,
};
const slots = [1, 2, 3, 4];
if (!process.env.SUPABASE_URL) throw new Error('Set SUPABASE_URL in the environment before seeding.');
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Set SUPABASE_SERVICE_ROLE_KEY in the environment before seeding.');
}
for (const slot of slots) {
  if (!passwords[slot]) throw new Error(`Set YAP_REVIEW_PASSWORD_${slot} in the environment before seeding.`);
  if (passwords[slot].length < 16) throw new Error('Use review passwords of at least 16 characters.');
}
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// A fixed file in this repository, never a path from input.
// eslint-disable-next-line security/detect-non-literal-fs-filename
const image = await readFile(new URL('../assets/images/icon.png', import.meta.url));

for (const slot of slots) {
  const id = `f1000000-0000-4000-8000-00000000000${slot}`;
  const email = `review${slot}@samarxkx.dev`;
  const password = passwords[slot];
  const existing = await admin.auth.admin.getUserById(id);
  if (existing.error && existing.error.status !== 404) throw new Error(`Cannot inspect review slot ${slot}.`);
  if (existing.data.user && existing.data.user.email !== email) {
    throw new Error(`Review slot ${slot} belongs to an unexpected identity; nothing changed for that slot.`);
  }
  if (!existing.data.user) {
    const created = await admin.auth.admin.createUser({ id, email, password, email_confirm: true });
    if (created.error) throw new Error(`Cannot create review slot ${slot}. Check the auth hook and email ownership.`);
  }
  const prepared = await admin.rpc('prepare_review_account', { slot });
  if (prepared.error)
    throw new Error(`Cannot prepare review slot ${slot}. Apply migrations; do not enrol an ordinary profile.`);
  // Only fill missing demo photos. Never overwrite edits or reset safety state on a rerun.
  const profile = await admin.from('profiles').select('photo_path,status').eq('id', id).single();
  if (profile.error) throw new Error(`Cannot read profile for review slot ${slot}.`);
  if (profile.data.status !== 'active')
    throw new Error(`Review slot ${slot} is restricted; use normal moderation before review.`);
  if (!profile.data.photo_path) {
    const paths = [];
    for (const name of ['review-profile', 'review-extra-1', 'review-extra-2', 'review-extra-3', 'review-extra-4']) {
      const path = `${id}/${name}.png`;
      const uploaded = await admin.storage
        .from('photos')
        .upload(path, image, { contentType: 'image/png', upsert: true });
      if (uploaded.error) throw new Error(`Cannot upload demo image for review slot ${slot}.`);
      paths.push(path);
    }
    const saved = await admin
      .from('profiles')
      .update({ photo_path: paths[0], photo_paths: paths }) // every photo, the main one first
      .eq('id', id);
    if (saved.error) throw new Error(`Cannot save demo images for review slot ${slot}.`);
  }
  // Prove the credentials supplied to the stores really work without email confirmation/OTP.
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let signedIn = await client.auth.signInWithPassword({ email, password });
  // A rerun with the same credentials must not revoke reviewers' current sessions. Only
  // change an existing password when the operator supplied a different one.
  if (existing.data.user && signedIn.error?.code === 'invalid_credentials') {
    const updated = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
    if (updated.error) throw new Error(`Cannot update the password for review slot ${slot}.`);
    signedIn = await client.auth.signInWithPassword({ email, password });
  }
  if (signedIn.error || signedIn.data.user?.id !== id) throw new Error(`Sign-in check failed for review slot ${slot}.`);
  const location = await client.rpc('review_location');
  if (location.error || !location.data) throw new Error(`Review location check failed for slot ${slot}.`);
  await client.auth.signOut({ scope: 'local' });
  console.log(`Ready: ${email} (isolated demonstration account; password not printed).`);
}
