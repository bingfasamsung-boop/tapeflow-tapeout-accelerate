// TapeFlow order inbox encryption built from the same audited primitives used by TAP-10.
// Wallet signatures deterministically derive an X25519 inbox key; private material
// remains in memory and is never submitted to a contract or stored by the app.
import { x25519 } from '@noble/curves/ed25519.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import {
  TapeSendError, addressBytes, ascii, bytesToHex, checksumAddress, concat, equalBytes, hexToBytes, uint256,
} from './bytes.js';
import { normalizedRS, personalMessageHash, recoverAddress } from './keys.js';
import { assertValidPublicKey } from './payload.js';

const VERSION = 1;
const ENVELOPE_BYTES = 1 + 32 + 24 + 48;

export function inboxKeyText({ holder, chainId, escrow }) {
  return [
    'TapeFlow wants you to sign in with your Ethereum account:',
    checksumAddress(holder),
    '',
    'Unlock your TapeFlow encrypted inbox. Anyone who obtains this signature can read your escrow messages. Only sign this inside the official TapeFlow app.',
    '',
    'URI: https://tapeflow.app',
    'Version: 1',
    `Chain ID: ${BigInt(chainId).toString(10)}`,
    'Nonce: tapeflow-inbox-v1',
    'Issued At: 2026-09-26T00:00:00Z',
    'Resources:',
    `- tapeflow:escrow:${checksumAddress(escrow)}`,
  ].join('\n');
}

export function deriveInboxKeyPair({ signature, holder, chainId, escrow }) {
  const text = inboxKeyText({ holder, chainId, escrow });
  const signer = recoverAddress(personalMessageHash(text), signature);
  if (signer !== String(holder).toLowerCase()) throw new TapeSendError('signer-mismatch', 'inbox signature signer mismatch');
  const info = concat(uint256(chainId), addressBytes(escrow), addressBytes(holder));
  const secretKey = hkdf(sha256, normalizedRS(signature), ascii('TapeFlow/inbox-key/v1'), info, 32);
  const publicKey = x25519.getPublicKey(secretKey);
  return { secretKey, publicKey, text };
}

function sharedSecret(secretKey, publicKey) {
  assertValidPublicKey(publicKey);
  let value;
  try { value = x25519.getSharedSecret(secretKey, publicKey); }
  catch { throw new TapeSendError('bad-key', 'X25519 key agreement failed'); }
  if (value.every((x) => x === 0)) throw new TapeSendError('bad-key', 'all-zero X25519 shared secret');
  return value;
}

function caseContext({ chainId, escrow, caseId, recipient }) {
  return concat(
    ascii('TapeFlow/case-key/v1'),
    uint256(chainId),
    addressBytes(escrow),
    hexToBytes(caseId, 32),
    addressBytes(recipient),
  );
}

function messageContext({ chainId, escrow, caseId }) {
  return concat(ascii('TapeFlow/case-message/v1'), uint256(chainId), addressBytes(escrow), hexToBytes(caseId, 32));
}

export function randomCaseKey() { return randomBytes(32); }

export function wrapCaseKey({ caseKey, recipientPublicKey, chainId, escrow, caseId, recipient }) {
  if (!(caseKey instanceof Uint8Array) || caseKey.length !== 32) throw new TapeSendError('bad-input', 'case key must be 32 bytes');
  assertValidPublicKey(recipientPublicKey);
  const e = randomBytes(32), E = x25519.getPublicKey(e), N = randomBytes(24);
  const context = caseContext({ chainId, escrow, caseId, recipient });
  const kek = hkdf(sha256, sharedSecret(e, recipientPublicKey), ascii('TapeFlow/case-wrap/v1'), concat(E, recipientPublicKey, context), 32);
  return concat(Uint8Array.of(VERSION), E, N, xchacha20poly1305(kek, N, context).encrypt(caseKey));
}

export function unwrapCaseKey({ envelope, secretKey, chainId, escrow, caseId, recipient }) {
  if (!(envelope instanceof Uint8Array) || envelope.length !== ENVELOPE_BYTES || envelope[0] !== VERSION) {
    throw new TapeSendError('damaged', 'unsupported case-key envelope');
  }
  const E = envelope.slice(1, 33), N = envelope.slice(33, 57), C = envelope.slice(57);
  const publicKey = x25519.getPublicKey(secretKey), context = caseContext({ chainId, escrow, caseId, recipient });
  const kek = hkdf(sha256, sharedSecret(secretKey, E), ascii('TapeFlow/case-wrap/v1'), concat(E, publicKey, context), 32);
  try { return xchacha20poly1305(kek, N, context).decrypt(C); }
  catch { throw new TapeSendError('damaged', 'case-key envelope authentication failed'); }
}

export function encryptCaseMessage({ caseKey, content, chainId, escrow, caseId }) {
  if (!(caseKey instanceof Uint8Array) || caseKey.length !== 32) throw new TapeSendError('bad-input', 'case key must be 32 bytes');
  const N = randomBytes(24), context = messageContext({ chainId, escrow, caseId });
  return concat(Uint8Array.of(VERSION), N, xchacha20poly1305(caseKey, N, context).encrypt(content));
}

export function decryptCaseMessage({ caseKey, payload, chainId, escrow, caseId }) {
  if (!(payload instanceof Uint8Array) || payload.length < 42 || payload[0] !== VERSION) throw new TapeSendError('damaged', 'unsupported encrypted message');
  const N = payload.slice(1, 25), context = messageContext({ chainId, escrow, caseId });
  try { return xchacha20poly1305(caseKey, N, context).decrypt(payload.slice(25)); }
  catch { throw new TapeSendError('damaged', 'message authentication failed'); }
}

export function sameKey(a, b) { return equalBytes(a, b); }
export { bytesToHex, hexToBytes };
