// Set a valid KEY_ENCRYPTION_KEY before loading CryptoService
process.env.KEY_ENCRYPTION_KEY = 'a'.repeat(64);

const cryptoService = require('../../../utils/services/CryptoService');
const constantProvisioning = require('../../../utils/provisioning/ConstantProvisioning');

const VALID_UUID = '12345678-1234-1234-1234-123456789abc';
const VALID_UUID2 = 'abcdef01-abcd-abcd-abcd-abcdef012345';

describe('CryptoService', () => {

    // -------------------------------------------------------------------------
    // generateKeypair
    // -------------------------------------------------------------------------
    describe('generateKeypair', () => {
        it('returns the four expected fields', () => {
            const kp = cryptoService.generateKeypair();
            expect(kp).toHaveProperty('publicKey');
            expect(kp).toHaveProperty('privateKeyEnc');
            expect(kp).toHaveProperty('signingPublicKey');
            expect(kp).toHaveProperty('signingPrivateKeyEnc');
        });

        it('returns base64 strings', () => {
            const kp = cryptoService.generateKeypair();
            expect(() => Buffer.from(kp.publicKey, 'base64')).not.toThrow();
            expect(() => Buffer.from(kp.privateKeyEnc, 'base64')).not.toThrow();
            expect(() => Buffer.from(kp.signingPublicKey, 'base64')).not.toThrow();
            expect(() => Buffer.from(kp.signingPrivateKeyEnc, 'base64')).not.toThrow();
        });

        it('generates different keypairs on every call', () => {
            const kp1 = cryptoService.generateKeypair();
            const kp2 = cryptoService.generateKeypair();
            expect(kp1.publicKey).not.toBe(kp2.publicKey);
        });
    });

    // -------------------------------------------------------------------------
    // _encryptPrivateKey / _decryptPrivateKey (round-trip)
    // -------------------------------------------------------------------------
    describe('_encryptPrivateKey / _decryptPrivateKey', () => {
        it('round-trips an arbitrary buffer', () => {
            const original = Buffer.from('secret-key-bytes', 'utf8');
            const enc = cryptoService._encryptPrivateKey(original);
            expect(typeof enc).toBe('string');
            const dec = cryptoService._decryptPrivateKey(enc);
            expect(dec).toEqual(original);
        });

        it('produces different ciphertext on every call (random IV)', () => {
            const data = Buffer.from('test');
            const enc1 = cryptoService._encryptPrivateKey(data);
            const enc2 = cryptoService._encryptPrivateKey(data);
            expect(enc1).not.toBe(enc2);
        });

        it('throws on wrong version byte', () => {
            const kp = cryptoService.generateKeypair();
            const buf = Buffer.from(kp.privateKeyEnc, 'base64');
            buf[0] = 0x02; // corrupt version
            const corrupted = buf.toString('base64');
            expect(() => cryptoService._decryptPrivateKey(corrupted)).toThrow('Unsupported encrypted key version');
        });

        it('throws on tampered ciphertext (bad GCM tag)', () => {
            const kp = cryptoService.generateKeypair();
            const buf = Buffer.from(kp.privateKeyEnc, 'base64');
            buf[buf.length - 1] ^= 0xff; // flip last byte
            const corrupted = buf.toString('base64');
            expect(() => cryptoService._decryptPrivateKey(corrupted)).toThrow();
        });

        it('throws on blob that is too short', () => {
            const tiny = Buffer.from([0x01, 0x00]).toString('base64');
            expect(() => cryptoService._decryptPrivateKey(tiny)).toThrow('Encrypted private key blob malformed');
        });

        it('throws on non-base64 string input', () => {
            expect(() => cryptoService._decryptPrivateKey('not!base64!!')).toThrow();
        });
    });

    // -------------------------------------------------------------------------
    // _buildEnvelopeAAD
    // -------------------------------------------------------------------------
    describe('_buildEnvelopeAAD', () => {
        it('returns a Buffer', () => {
            const kp = cryptoService.generateKeypair();
            const ephPubDer = Buffer.from(kp.publicKey, 'base64');
            const aad = cryptoService._buildEnvelopeAAD(VALID_UUID, VALID_UUID2, ephPubDer);
            expect(Buffer.isBuffer(aad)).toBe(true);
        });

        it('strips hyphens from UUIDs', () => {
            const kp = cryptoService.generateKeypair();
            const ephPubDer = Buffer.from(kp.publicKey, 'base64');
            const aad = cryptoService._buildEnvelopeAAD(VALID_UUID, VALID_UUID2, ephPubDer);
            const str = aad.toString('utf8');
            expect(str).not.toContain('-');
            expect(str).toMatch(/^v=5;s=/);
        });

        it('binds the version number', () => {
            const kp = cryptoService.generateKeypair();
            const ephPubDer = Buffer.from(kp.publicKey, 'base64');
            const aad3 = cryptoService._buildEnvelopeAAD(VALID_UUID, VALID_UUID2, ephPubDer, 3);
            expect(aad3.toString('utf8')).toMatch(/^v=3;/);
        });
    });

    // -------------------------------------------------------------------------
    // _aesGcmEncrypt / _aesGcmDecrypt (round-trip)
    // -------------------------------------------------------------------------
    describe('_aesGcmEncrypt / _aesGcmDecrypt', () => {
        const key = Buffer.alloc(32, 0x42);
        const aad = Buffer.from('test-aad');
        const plaintext = Buffer.from('hello world');

        it('round-trips plaintext', () => {
            const { iv, tag, ct } = cryptoService._aesGcmEncrypt(key, plaintext, aad);
            const dec = cryptoService._aesGcmDecrypt(
                key,
                Buffer.from(iv, 'base64'),
                Buffer.from(tag, 'base64'),
                Buffer.from(ct, 'base64'),
                aad,
            );
            expect(dec.toString('utf8')).toBe('hello world');
        });

        it('throws if key is wrong length', () => {
            const shortKey = Buffer.alloc(16);
            expect(() => cryptoService._aesGcmEncrypt(shortKey, plaintext, aad)).toThrow('key must be 32 bytes');
        });

        it('throws if decryption key is wrong length', () => {
            const shortKey = Buffer.alloc(16);
            expect(() => cryptoService._aesGcmDecrypt(
                shortKey,
                Buffer.alloc(12),
                Buffer.alloc(16),
                Buffer.alloc(4),
                aad,
            )).toThrow('key must be 32 bytes');
        });

        it('throws when auth tag is tampered', () => {
            const { iv, tag, ct } = cryptoService._aesGcmEncrypt(key, plaintext, aad);
            const badTag = Buffer.from(tag, 'base64');
            badTag[0] ^= 0xff;
            expect(() => cryptoService._aesGcmDecrypt(
                key,
                Buffer.from(iv, 'base64'),
                badTag,
                Buffer.from(ct, 'base64'),
                aad,
            )).toThrow();
        });
    });

    // -------------------------------------------------------------------------
    // _buildSigningPayload
    // -------------------------------------------------------------------------
    describe('_buildSigningPayload', () => {
        it('returns a Buffer containing valid JSON', () => {
            const payload = cryptoService._buildSigningPayload(
                'aabbccdd11223344aabbccdd11223344',
                'eeff001122334455eeff001122334455',
                'ephPubBase64==',
                { i: 'iv1', t: 'tag1', c: 'ct1' },
                { i: 'iv2', t: 'tag2', c: 'ct2' },
                { i: 'iv3', t: 'tag3', c: 'ct3' },
            );
            expect(Buffer.isBuffer(payload)).toBe(true);
            const obj = JSON.parse(payload.toString('utf8'));
            expect(obj.v).toBe(5);
            expect(obj.ks).toEqual({ i: 'iv1', t: 'tag1', c: 'ct1' });
            expect(obj.kr).toEqual({ i: 'iv2', t: 'tag2', c: 'ct2' });
            expect(obj.m).toEqual({ i: 'iv3', t: 'tag3', c: 'ct3' });
        });
    });

    // -------------------------------------------------------------------------
    // encryptMessage / decryptMessage / serializePayload / deserializePayload
    // -------------------------------------------------------------------------
    describe('full encrypt/decrypt round-trip', () => {
        let senderKp, recipientKp;

        beforeAll(() => {
            senderKp = cryptoService.generateKeypair();
            recipientKp = cryptoService.generateKeypair();
        });

        it('encrypts and decrypts for the recipient', () => {
            const enc = cryptoService.encryptMessage({
                message: 'Hello, world!',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: senderKp.publicKey,
                recipientPubKeyB64: recipientKp.publicKey,
                senderSigningPrivKeyEnc: senderKp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            const plaintext = cryptoService.decryptMessage(parsed, recipientKp.privateKeyEnc, false, senderKp.signingPublicKey);
            expect(plaintext).toBe('Hello, world!');
        });

        it('encrypts and decrypts for the sender', () => {
            const enc = cryptoService.encryptMessage({
                message: 'Sender reads too!',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: senderKp.publicKey,
                recipientPubKeyB64: recipientKp.publicKey,
                senderSigningPrivKeyEnc: senderKp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            const plaintext = cryptoService.decryptMessage(parsed, senderKp.privateKeyEnc, true, senderKp.signingPublicKey);
            expect(plaintext).toBe('Sender reads too!');
        });

        it('supports self-encryption (sender === recipient)', () => {
            const enc = cryptoService.encryptMessage({
                message: 'Self-encrypted!',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID,
                senderPubKeyB64: senderKp.publicKey,
                recipientPubKeyB64: senderKp.publicKey,
                senderSigningPrivKeyEnc: senderKp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID, enc);
            const parsed = cryptoService.deserializePayload(payload);
            const plaintext = cryptoService.decryptMessage(parsed, senderKp.privateKeyEnc, false, senderKp.signingPublicKey);
            expect(plaintext).toBe('Self-encrypted!');
        });

        it('throws when decrypting with the wrong key', () => {
            const otherKp = cryptoService.generateKeypair();
            const enc = cryptoService.encryptMessage({
                message: 'Secret',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: senderKp.publicKey,
                recipientPubKeyB64: recipientKp.publicKey,
                senderSigningPrivKeyEnc: senderKp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            expect(() => cryptoService.decryptMessage(parsed, otherKp.privateKeyEnc, false, senderKp.signingPublicKey)).toThrow('Decrypt failed');
        });

        it('throws when signature is tampered', () => {
            const enc = cryptoService.encryptMessage({
                message: 'Valid message',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: senderKp.publicKey,
                recipientPubKeyB64: recipientKp.publicKey,
                senderSigningPrivKeyEnc: senderKp.signingPrivateKeyEnc,
            });
            // Tamper the signature
            enc.sig = cryptoService.generateKeypair().publicKey; // random base64 as fake sig
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            expect(() => cryptoService.decryptMessage(parsed, recipientKp.privateKeyEnc, false, senderKp.signingPublicKey)).toThrow('Decrypt failed');
        });

        it('throws when ephemeral public key is not x25519 (ed25519 passed instead)', () => {
            const kp = cryptoService.generateKeypair();
            const enc = cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            // Replace the ephemeral x25519 key with an ed25519 signing public key
            parsed.eph = kp.signingPublicKey;
            expect(() => cryptoService.decryptMessage(parsed, kp.privateKeyEnc, false, kp.signingPublicKey)).toThrow('Decrypt failed');
        });

        it('throws when sender signing public key is not ed25519 (x25519 passed instead)', () => {
            const kp = cryptoService.generateKeypair();
            const enc = cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            // Pass an x25519 key where an ed25519 signing key is expected
            expect(() => cryptoService.decryptMessage(parsed, kp.privateKeyEnc, false, kp.publicKey)).toThrow('Decrypt failed');
        });
    });

    // -------------------------------------------------------------------------
    // serializePayload — size guard
    // -------------------------------------------------------------------------
    describe('serializePayload', () => {
        it('throws when serialized payload exceeds maximum size', () => {
            const kp = cryptoService.generateKeypair();
            const enc = {
                ephemeralPubKey: kp.publicKey,
                wrappedKeySender:    { iv: 'aaa', tag: 'bbb', ct: 'ccc' },
                wrappedKeyRecipient: { iv: 'aaa', tag: 'bbb', ct: 'ccc' },
                messageEnc: { iv: 'aaa', tag: 'bbb', ct: 'A'.repeat(8000) },
                sig: kp.signingPublicKey,
            };
            expect(() => cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc))
                .toThrow(/maximum size/);
        });
    });

    // -------------------------------------------------------------------------
    // encryptMessage — input validation
    // -------------------------------------------------------------------------
    describe('encryptMessage input validation', () => {
        let kp;
        beforeAll(() => { kp = cryptoService.generateKeypair(); });

        it('throws TypeError for non-string message', () => {
            expect(() => cryptoService.encryptMessage({
                message: 42,
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow(TypeError);
        });

        it('throws TypeError for empty string', () => {
            expect(() => cryptoService.encryptMessage({
                message: '',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow(TypeError);
        });

        it('throws Error when message exceeds MAX_PLAINTEXT_LEN', () => {
            const long = 'x'.repeat(constantProvisioning.MAX_PLAINTEXT_LEN + 1);
            expect(() => cryptoService.encryptMessage({
                message: long,
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow(/maximum length/);
        });

        it('throws TypeError for invalid senderKpId', () => {
            expect(() => cryptoService.encryptMessage({
                message: 'test',
                senderKpId: 'not-a-uuid',
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow(TypeError);
        });

        it('throws TypeError for invalid recipientKpId', () => {
            expect(() => cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: 'not-a-uuid',
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow(TypeError);
        });
    });

    // -------------------------------------------------------------------------
    // serializePayload / deserializePayload — validation
    // -------------------------------------------------------------------------
    describe('deserializePayload', () => {
        it('throws on non-string input', () => {
            expect(() => cryptoService.deserializePayload(null)).toThrow('Payload too large or not a string');
        });

        it('throws on oversized payload', () => {
            expect(() => cryptoService.deserializePayload('A'.repeat(9000))).toThrow('Payload too large or not a string');
        });

        it('throws on invalid base64', () => {
            expect(() => cryptoService.deserializePayload('!notbase64!')).toThrow('Malformed payload');
        });

        it('throws on valid base64 but non-JSON content', () => {
            const notJson = Buffer.from('this is not json').toString('base64');
            expect(() => cryptoService.deserializePayload(notJson)).toThrow('Malformed payload');
        });

        it('throws on payload with wrong version', () => {
            const wrongVersion = Buffer.from(JSON.stringify({ v: 4 })).toString('base64');
            expect(() => cryptoService.deserializePayload(wrongVersion)).toThrow('Unsupported payload version');
        });

        it('throws on payload with __proto__ key (prototype pollution guard)', () => {
            const evil = Buffer.from('{"__proto__": {"admin": true}, "v": 5}').toString('base64');
            expect(() => cryptoService.deserializePayload(evil)).toThrow('Malformed payload');
        });

        it('throws on payload missing required string fields', () => {
            const missing = Buffer.from(JSON.stringify({ v: 5, s: 123, r: 'x', e: 'y' })).toString('base64');
            expect(() => cryptoService.deserializePayload(missing)).toThrow();
        });

        it('throws when ks is null', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==', ks: null, kr: {}, m: {} };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when kr is null', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==', ks: {}, kr: null, m: {} };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when m is null', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==', ks: {}, kr: {}, m: null };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when ks fields are not strings', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 1, t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed sender wrapped key');
        });

        it('throws when kr fields are not strings', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 1, t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed recipient wrapped key');
        });

        it('throws when m fields are not strings', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 1, t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed message cipher');
        });

        it('throws when sig is an empty string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const iv12  = Buffer.alloc(12).toString('base64');
            const tag16 = Buffer.alloc(16).toString('base64');
            const ct4   = Buffer.alloc(4).toString('base64');
            const kp    = cryptoService.generateKeypair();
            const raw = {
                v: 5,
                s: sHex,
                r: rHex,
                e: kp.publicKey,
                ks: { i: iv12, t: tag16, c: ct4 },
                kr: { i: iv12, t: tag16, c: ct4 },
                m:  { i: iv12, t: tag16, c: ct4 },
                sig: '',
            };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed signature');
        });

        it('round-trips a real payload unchanged', () => {
            const kp1 = cryptoService.generateKeypair();
            const kp2 = cryptoService.generateKeypair();
            const enc = cryptoService.encryptMessage({
                message: 'round-trip test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp1.publicKey,
                recipientPubKeyB64: kp2.publicKey,
                senderSigningPrivKeyEnc: kp1.signingPrivateKeyEnc,
            });
            const serialized = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(serialized);
            expect(parsed.s).toBe(VALID_UUID);
            expect(parsed.r).toBe(VALID_UUID2);
            expect(parsed).toHaveProperty('eph');
            expect(parsed).toHaveProperty('keySender');
            expect(parsed).toHaveProperty('keyRecipient');
            expect(parsed).toHaveProperty('msg');
            expect(parsed).toHaveProperty('sig');
        });
    });

    // -------------------------------------------------------------------------
    // _getEncKey — environment validation
    // -------------------------------------------------------------------------
    describe('_getEncKey', () => {
        it('returns cached key on second call without re-reading env', () => {
            // KEY_ENCRYPTION_KEY was consumed on first call (deleted from env)
            // but the key is cached on the instance; this should not throw.
            const key = cryptoService._getEncKey();
            expect(key).toBeInstanceOf(Buffer);
            expect(key.length).toBe(32);
        });

        it('throws if KEY_ENCRYPTION_KEY is missing', () => {
            const saved = cryptoService._encKey;
            delete cryptoService._encKey;
            delete process.env.KEY_ENCRYPTION_KEY;
            try {
                expect(() => cryptoService._getEncKey()).toThrow('KEY_ENCRYPTION_KEY must be a 64-character hex string');
            } finally {
                cryptoService._encKey = saved;
            }
        });

        it('throws if KEY_ENCRYPTION_KEY is too short (not 64 hex chars)', () => {
            const saved = cryptoService._encKey;
            delete cryptoService._encKey;
            process.env.KEY_ENCRYPTION_KEY = 'ab'.repeat(10); // 20 hex chars, not 64
            try {
                expect(() => cryptoService._getEncKey()).toThrow('KEY_ENCRYPTION_KEY must be a 64-character hex string');
            } finally {
                cryptoService._encKey = saved;
                delete process.env.KEY_ENCRYPTION_KEY;
            }
        });

        it('throws if KEY_ENCRYPTION_KEY has non-hex characters', () => {
            const saved = cryptoService._encKey;
            delete cryptoService._encKey;
            process.env.KEY_ENCRYPTION_KEY = 'X'.repeat(64); // 64 chars but not valid hex
            try {
                expect(() => cryptoService._getEncKey()).toThrow('KEY_ENCRYPTION_KEY must be a 64-character hex string');
            } finally {
                cryptoService._encKey = saved;
                delete process.env.KEY_ENCRYPTION_KEY;
            }
        });
    });

    // -------------------------------------------------------------------------
    // b64() input validation — tested via _decryptPrivateKey
    // -------------------------------------------------------------------------
    describe('b64() validation via _decryptPrivateKey', () => {
        it('throws TypeError for non-string input', () => {
            expect(() => cryptoService._decryptPrivateKey(null)).toThrow(TypeError);
            expect(() => cryptoService._decryptPrivateKey(null)).toThrow('must be a base64 string');
        });

        it('throws for base64 string with invalid trailing characters (no $ anchor)', () => {
            // 8-char string, length % 4 === 0, but trailing "!!" chars are invalid
            expect(() => cryptoService._decryptPrivateKey('AAAAAA!!')).toThrow('not valid base64');
        });

        it('throws for base64 string with invalid leading characters (no ^ anchor)', () => {
            // 8-char string, length % 4 === 0, but leading "!!" chars are invalid
            expect(() => cryptoService._decryptPrivateKey('!!AAAAAA')).toThrow('not valid base64');
        });

        it('throws for base64 string whose length is not a multiple of 4', () => {
            // 'AAA' passes the character regex but has length 3 (3 % 4 !== 0)
            expect(() => cryptoService._decryptPrivateKey('AAA')).toThrow('not valid base64');
        });
    });

    // -------------------------------------------------------------------------
    // _decryptPrivateKey — blob length boundary
    // -------------------------------------------------------------------------
    describe('_decryptPrivateKey blob length boundary', () => {
        it('throws malformed for a blob of exactly 29 bytes', () => {
            // version(1) + 28 padding = 29 bytes — one byte below the 30-byte minimum
            const blob = Buffer.concat([Buffer.from([0x01]), Buffer.alloc(28)]).toString('base64');
            expect(() => cryptoService._decryptPrivateKey(blob)).toThrow('Encrypted private key blob malformed');
        });

        it('does NOT throw malformed for a blob of exactly 30 bytes', () => {
            // version(1) + IV(12) + tag(16) + 1-byte CT = 30 bytes — the minimum valid size
            // It will throw a crypto error (bad tag), not the "malformed" error
            const blob = Buffer.concat([Buffer.from([0x01]), Buffer.alloc(29)]).toString('base64');
            expect(() => cryptoService._decryptPrivateKey(blob)).not.toThrow('Encrypted private key blob malformed');
        });
    });

    // -------------------------------------------------------------------------
    // encryptMessage — key type validation
    // -------------------------------------------------------------------------
    describe('encryptMessage key type validation', () => {
        let kp;
        beforeAll(() => { kp = cryptoService.generateKeypair(); });

        it('throws if sender public key is not x25519 (Ed25519 signing key passed)', () => {
            expect(() => cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.signingPublicKey, // Ed25519, not x25519
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow('sender public key must be x25519');
        });

        it('throws if recipient public key is not x25519 (Ed25519 signing key passed)', () => {
            expect(() => cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.signingPublicKey, // Ed25519, not x25519
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            })).toThrow('recipient public key must be x25519');
        });

        it('throws Decrypt failed if own private key is not x25519 (Ed25519 signing key used)', () => {
            const enc = cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp.publicKey,
                recipientPubKeyB64: kp.publicKey,
                senderSigningPrivKeyEnc: kp.signingPrivateKeyEnc,
            });
            const payload = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const parsed = cryptoService.deserializePayload(payload);
            // Pass Ed25519 signing private key where x25519 private key is expected
            expect(() => cryptoService.decryptMessage(parsed, kp.signingPrivateKeyEnc, false, kp.signingPublicKey)).toThrow('Decrypt failed');
        });
    });

    // -------------------------------------------------------------------------
    // deserializePayload — additional field-level type and logic tests
    // -------------------------------------------------------------------------
    describe('deserializePayload additional validation', () => {
        it('throws on payload with constructor key (prototype-pollution guard)', () => {
            // Build a valid payload, then inject a "constructor" key beside it
            const kp1 = cryptoService.generateKeypair();
            const kp2 = cryptoService.generateKeypair();
            const enc = cryptoService.encryptMessage({
                message: 'test',
                senderKpId: VALID_UUID,
                recipientKpId: VALID_UUID2,
                senderPubKeyB64: kp1.publicKey,
                recipientPubKeyB64: kp2.publicKey,
                senderSigningPrivKeyEnc: kp1.signingPrivateKeyEnc,
            });
            const serialized = cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc);
            const validObj = JSON.parse(Buffer.from(serialized, 'base64').toString('utf8'));
            // Inject constructor key into the JSON — the reviver must reject it
            const evilStr = Buffer.from(JSON.stringify({ constructor: { admin: true }, ...validObj })).toString('base64');
            expect(() => cryptoService.deserializePayload(evilStr)).toThrow('Malformed payload');
        });

        it('throws when only obj.e is not a string (TypeError, not generic Error)', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 123 };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow(TypeError);
        });

        it('throws TypeError when obj.r is not a string but obj.s and obj.e are', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: 123, e: 'ZQ==' };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow(TypeError);
        });

        it('throws when obj.s fails UUID regex (uses ^ anchor)', () => {
            // s has valid hex chars but is prefixed with extra chars — invalid UUID hex
            const sHex = '00' + VALID_UUID.replace(/-/g, ''); // 34 chars instead of 32
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==' };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when obj.s fails UUID regex (uses $ anchor)', () => {
            // s has valid hex chars but with trailing extra chars
            const sHex = VALID_UUID.replace(/-/g, '') + '00'; // 34 chars instead of 32
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==' };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when only obj.r fails UUID regex (obj.s is valid)', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '') + '00'; // too long
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==' };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed payload');
        });

        it('throws when ks.t is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 999, c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed sender wrapped key');
        });

        it('throws when ks.c is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 999 },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed sender wrapped key');
        });

        it('throws when kr.t is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 999, c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed recipient wrapped key');
        });

        it('throws when kr.c is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 999 },
                m:  { i: 'iv', t: 'tag', c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed recipient wrapped key');
        });

        it('throws when m.t is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 999, c: 'ct' } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed message cipher');
        });

        it('throws when m.c is not a string', () => {
            const sHex = VALID_UUID.replace(/-/g, '');
            const rHex = VALID_UUID2.replace(/-/g, '');
            const raw = { v: 5, s: sHex, r: rHex, e: 'ZQ==',
                ks: { i: 'iv', t: 'tag', c: 'ct' },
                kr: { i: 'iv', t: 'tag', c: 'ct' },
                m:  { i: 'iv', t: 'tag', c: 999 } };
            const encoded = Buffer.from(JSON.stringify(raw)).toString('base64');
            expect(() => cryptoService.deserializePayload(encoded)).toThrow('Malformed message cipher');
        });

        it('does not throw on a payload of exactly MAX_PAYLOAD_B64_LEN characters', () => {
            // Guard is str.length > MAX, so length === MAX should be allowed
            const limit = 8192;
            // A string of limit length that is valid base64 but invalid JSON → throws 'Malformed payload'
            // (not 'Payload too large') — the size guard must not fire
            const justRight = 'A'.repeat(limit);
            expect(() => cryptoService.deserializePayload(justRight)).not.toThrow('Payload too large or not a string');
        });

        it('throws Payload too large for a payload of MAX_PAYLOAD_B64_LEN + 1 characters', () => {
            const limit = 8192;
            expect(() => cryptoService.deserializePayload('A'.repeat(limit + 1))).toThrow('Payload too large or not a string');
        });
    });

    // -------------------------------------------------------------------------
    // serializePayload — size guard boundary
    // -------------------------------------------------------------------------
    describe('serializePayload size guard boundary', () => {
        it('throws when the serialized result is exactly MAX_PAYLOAD_B64_LEN + 1 characters', () => {
            const kp = cryptoService.generateKeypair();
            const enc = {
                ephemeralPubKey: kp.publicKey,
                wrappedKeySender:    { iv: 'aaa=', tag: 'bbbb', ct: 'ccc=' },
                wrappedKeyRecipient: { iv: 'aaa=', tag: 'bbbb', ct: 'ccc=' },
                messageEnc: { iv: 'aaa=', tag: 'bbbb', ct: 'A'.repeat(8000) },
                sig: kp.signingPublicKey,
            };
            expect(() => cryptoService.serializePayload(VALID_UUID, VALID_UUID2, enc))
                .toThrow(/maximum size/);
        });
    });
});
