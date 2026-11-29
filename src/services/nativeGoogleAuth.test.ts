import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNativeGoogleAuthRelayUrl,
  buildRelaySuccessRedirectUrl,
  normalizeWebOrigin,
  parseNativeGoogleAuthCallbackUrl,
} from './nativeGoogleAuth';

test('normalizeWebOrigin validates HTTPS/HTTP origins and strips paths', () => {
  assert.equal(normalizeWebOrigin('https://zenoxyz.vercel.app/some/path?x=1'), 'https://zenoxyz.vercel.app');
  assert.equal(normalizeWebOrigin('zenoxyz.vercel.app'), 'https://zenoxyz.vercel.app');
  assert.equal(normalizeWebOrigin('javascript:alert(1)'), null);
});

test('buildNativeGoogleAuthRelayUrl and parseNativeGoogleAuthCallbackUrl roundtrip securely with nonce check', () => {
  const relayUrl = buildNativeGoogleAuthRelayUrl({
    webOrigin: 'https://zenoxyz.vercel.app',
    nonce: 'abc123nonce',
  });
  assert.ok(relayUrl.includes('zenox_app_auth=1'));
  assert.ok(relayUrl.includes('nonce=abc123nonce'));

  const callbackUrl = buildRelaySuccessRedirectUrl('io.zenox.app://auth-callback', {
    idToken: 'id_tok_xyz',
    accessToken: 'ya29.access',
    uid: 'fb_uid_1',
    email: 'User@Gmail.com',
    displayName: 'Zenox User',
    photoURL: 'https://example.com/p.png',
    nonce: 'abc123nonce',
  });

  const parsed = parseNativeGoogleAuthCallbackUrl(callbackUrl, 'abc123nonce');
  assert.equal(parsed.success, true);
  assert.equal(parsed.payload?.idToken, 'id_tok_xyz');
  assert.equal(parsed.payload?.accessToken, 'ya29.access');
  assert.equal(parsed.payload?.email, 'user@gmail.com');
  assert.equal(parsed.payload?.uid, 'fb_uid_1');

  const mismatched = parseNativeGoogleAuthCallbackUrl(callbackUrl, 'wrong_nonce');
  assert.equal(mismatched.success, false);
  assert.ok(mismatched.error?.includes('nonce mismatch'));
});
