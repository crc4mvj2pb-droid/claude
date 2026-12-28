/**
 * Biométrie via WebAuthn + extension PRF. L'empreinte ou le visage ne quittent jamais l'appareil :
 * l'authentificateur dérive un secret qui déballe la clé de coffre. Sans PRF, on refuse d'activer :
 * un simple « oui, c'est bien vous » ne protégerait rien.
 */
import { fromB64, toB64, type Bytes } from '../../core/crypto/bytes';
import { randomBytes } from '../../core/crypto/random';
import { KeyguardError } from '../../core/errors';

export async function passkeyAvailable(): Promise<boolean> {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch { return false; }
}

async function evaluate(credentialId: string, prfSalt: string): Promise<Bytes> {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32), userVerification: 'required',
      allowCredentials: [{ type: 'public-key', id: fromB64(credentialId) }],
      extensions: { prf: { eval: { first: fromB64(prfSalt) } } },
    },
  }).catch(() => null) as PublicKeyCredential | null;
  if (!cred) throw new KeyguardError('passkey_cancelled');
  const out = cred.getClientExtensionResults().prf?.results?.first;
  if (!out) throw new KeyguardError('passkey_unsupported');
  return new Uint8Array(out as ArrayBuffer);
}

export async function registerPasskey(label: string) {
  const prfSalt = toB64(randomBytes(32));
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'KEYGUARD' }, user: { id: randomBytes(16), name: label, displayName: label },
      challenge: randomBytes(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      extensions: { prf: {} },
    },
  }).catch(() => null) as PublicKeyCredential | null;
  if (!cred) throw new KeyguardError('passkey_cancelled');
  if (!cred.getClientExtensionResults().prf?.enabled) throw new KeyguardError('passkey_unsupported');
  const credentialId = toB64(new Uint8Array(cred.rawId));
  return { credentialId, prfSalt, prf: await evaluate(credentialId, prfSalt) };
}

export const unlockWithPasskey = evaluate;
