import { describe, expect, it } from 'vitest';
import { toBase32 } from '../src/core/crypto/bytes';
import { otpCode, otpText, parseOtp } from '../src/core/crypto/otp';
import { reconcile } from '../src/core/sync/merge';
import { buildAccount } from '../src/core/vault/accounts';
import { parseCsv, readExport } from '../src/core/import/csv';
import { nextcloudBase, nextcloudConnector } from '../src/core/rotation/connectors/nextcloud';

describe('import CSV', () => {
  it('lit guillemets, virgules et retours à la ligne', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","l1\nl2"\r\n')).toEqual([['a', 'b'], ['x, "y"', 'l1\nl2']]);
    expect(() => parseCsv('a\n"ouvert')).toThrow();
  });
  it.each([
    ['Chrome', 'name,url,username,password,note\nex,https://ex.fr/login,moi,p1,n'],
    ['Bitwarden', 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,ex,n,,0,https://ex.fr/login,moi,p1,'],
    ['1Password', 'Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nex,https://ex.fr/login,moi,p1,,false,false,,n'],
    ['Safari', 'Title,URL,Username,Password,Notes,OTPAuth\nex,https://ex.fr/login,moi,p1,n,'],
  ])('%s', (_n, csv) => expect(readExport(csv, []).accounts).toEqual([{ name: 'ex', url: 'https://ex.fr/login', username: 'moi', password: 'p1', notes: 'n', category: 'other' }]));
  it('compte doublons et lignes sans mot de passe, garde les adresses non web en note', () => {
    const r = readExport('url,username,password\nhttps://a.fr,u,p\nhttps://a.fr/x,u,p\nhttps://b.fr,u,\nandroid://hash@app,u,p2', []);
    expect([r.accounts.length, r.duplicates, r.withoutPassword]).toEqual([2, 1, 1]);
    expect(r.accounts[1]!.notes).toContain('android://');
    expect(() => readExport('colonne\nx', [])).toThrow();
  });
});

describe('codes 2FA des comptes', () => {
  // Vecteurs publiés dans la RFC 6238, annexe B.
  it.each([['SHA1', '12345678901234567890', '94287082'], ['SHA256', '12345678901234567890123456789012', '46119246'], ['SHA512', '1234567890123456789012345678901234567890123456789012345678901234', '90693936']])('%s', async (alg, seed, code) => {
    const o = parseOtp(`otpauth://totp/X:moi?secret=${toBase32(new TextEncoder().encode(seed))}&digits=8&algorithm=${alg}`);
    expect(await otpCode(o, 59_000)).toEqual({ code, expiresIn: 1 });
    expect(parseOtp(otpText(o))).toEqual(o);
  });
  it('lit une clé recopiée, refuse ce qu’il ne sait pas calculer', () => {
    expect(parseOtp(' jbsw y3dp-ehpk 3pxp ')).toEqual({ secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, hash: 'SHA-1' });
    for (const x of ['', '123456', 'https://a.fr', 'otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP', 'otpauth://totp/x', 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=MD5', 'steam://JBSWY3DPEHPK3PXP']) expect(() => parseOtp(x)).toThrow();
  });
  it('import : la clé est reprise ; illisible, elle va dans les notes', () => {
    const r = readExport('name,url,username,password,totp\na,https://a.fr,u,p,JBSWY3DPEHPK3PXP\nb,https://b.fr,u,p,steam://ABC', []).accounts;
    expect(r[0]!.otp!.secret).toBe('JBSWY3DPEHPK3PXP'); expect(r[1]!.otp).toBeUndefined(); expect(r[1]!.notes).toContain('steam://ABC');
  });
  it('deux appareils : aucune clé 2FA ne se perd', () => {
    const o = (secret: string) => parseOtp(secret.repeat(16)), base = buildAccount({ name: 'a', url: '', username: 'u', password: 'p', category: 'other', notes: '' }, 0, 90);
    expect(reconcile({ ...base, name: 'renommé' }, { ...base, otp: o('A') }).otp).toEqual(o('A'));
    expect(reconcile({ ...base, otp: o('A') }, { ...base, otp: o('B') })).toMatchObject({ otp: o('A'), otpOld: [o('B')] });
    expect(reconcile({ ...base, otp: o('A') }, { ...base, otp: o('B'), otpOld: [o('A')] })).toMatchObject({ otp: o('B'), otpOld: [o('A')] });
    expect(reconcile({ ...base, otp: null, otpOld: [o('A')] }, { ...base, otp: o('A') })).toMatchObject({ otp: null, otpOld: [o('A')] });
  });
});

describe('Nextcloud', () => {
  it('n’envoie jamais le mot de passe en clair ni hors de l’instance', () => {
    expect(nextcloudBase('https://c.fr/nuage/index.php/login')).toBe('https://c.fr/nuage');
    expect(nextcloudBase('https://c.fr/')).toBe('https://c.fr');
    expect(nextcloudBase('http://c.fr/')).toBeNull();
    expect(nextcloudBase('http://127.0.0.1:8088/')).toBe('http://127.0.0.1:8088');
  });
  const ctx = { accountId: 'a', username: 'u', url: 'https://c.fr/', signal: new AbortController().signal };
  const reply = (status: number, body: string) => nextcloudConnector((async () => new Response(body, { status })) as unknown as typeof fetch);
  it('distingue mauvais mot de passe, 2FA et ralentissement', async () => {
    expect(await reply(401, '<message>Unauthorised</message>').verify(ctx, 'x')).toBe('invalid');
    expect(await reply(401, '{"message":"Current user is not logged in"}').verify(ctx, 'x')).toBe('unknown');
    expect(await reply(429, '').verify(ctx, 'x')).toBe('unknown');
    expect(await reply(200, '{"ocs":{"data":{"id":"u"}}}').verify(ctx, 'x')).toBe('valid');
    expect(await reply(401, 'Current user is not logged in').changePassword(ctx, 'x', 'y')).toEqual({ status: 'user_action', code: 'mfa_required' });
  });
});
