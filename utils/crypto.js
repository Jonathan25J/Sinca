const crypto = require('node:crypto');
require('dotenv').config();

/**
 * CryptoUtil provides all cryptographic operations used by the Sinca bot.
 *
 * ## Overview
 * - EC P-256 keypair generation with at-rest private-key encryption.
 * - ECDH key agreement combined with AES-256-GCM for message encryption and
 *   decryption.
 * - Compact payload serialisation for storage/transmission in Discord messages.
 *
 * ## Key storage
 * Private keys are **never** stored in plaintext. Before being written to the
 * database they are encrypted with AES-256-GCM using the 32-byte
 * `KEY_ENCRYPTION_KEY` environment variable (64 hex characters). The encrypted
 * blob layout is: `[12-byte IV][16-byte GCM tag][ciphertext]`, base64-encoded.
 *
 * ## Encryption protocol (per message)
 * 1. Decrypt the sender's at-rest private key blob.
 * 2. Perform ECDH (P-256) with the sender's private key and the recipient's
 *    public key to obtain a 32-byte raw shared secret.
 * 3. Stretch the shared secret through HKDF-SHA-256 (info label `"sinca-v1"`,
 *    no salt) to produce a 256-bit AES session key.
 * 4. Encrypt the plaintext with AES-256-GCM (random 96-bit IV per message),
 *    returning `{ ct, iv, tag }` — all base64-encoded.
 *
 * Because ECDH is symmetric, either the sender or the recipient can decrypt the
 * message using their own private key and the other party's public key.
 *
 * ## Self-encryption
 * Pass the sender's own public key as `recipientPubKeyB64` to produce a message
 * that only the sender can decrypt. The ECDH shared secret is derived from the
 * same key pair on both sides and is deterministic, so the round-trip works
 * correctly.
 *
 * ## Making changes
 * - `_getEncKey()` — reads KEY_ENCRYPTION_KEY from the environment (cached).
 * - `generateKeypair()` — creates a new P-256 keypair and returns the public
 *   key (base64 DER SPKI) and the encrypted private key (base64 blob).
 * - `encryptMessage(message, senderPrivKeyEnc, recipientPubKeyB64)` — encrypts
 *   a UTF-8 string; returns `{ ct, iv, tag }`.
 * - `decryptMessage(payload, recipientPrivKeyEnc, senderPubKeyB64)` — decrypts
 *   a `{ ct, iv, tag }` payload; returns the plaintext string.
 * - `serializePayload / deserializePayload` — compact JSON format (version 1)
 *   used to pass encrypted messages through Discord.
 */
class CryptoUtil {

    /**
     * Lazily resolve and cache the 32-byte key-encryption key from the
     * `KEY_ENCRYPTION_KEY` environment variable (must be 64 hex chars).
     *
     * @returns {Buffer} 32-byte key buffer
     * @throws {Error} when the env var is missing or has the wrong length
     */
    _getEncKey() {
        if (this._encKey) return this._encKey;
        const hex = process.env.KEY_ENCRYPTION_KEY;
        if (!hex || hex.length !== 64) {
            throw new Error('KEY_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
        }
        this._encKey = Buffer.from(hex, 'hex');
        return this._encKey;
    }

    /**
     * Generate a new P-256 EC keypair.
     *
     * @returns {{ publicKey: string, privateKeyEnc: string }}
     *   `publicKey`     — base64 DER SPKI public key (safe to store/share)
     *   `privateKeyEnc` — AES-256-GCM encrypted private key, base64-encoded
     */
    generateKeypair() {
        const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
            namedCurve: 'P-256',
            publicKeyEncoding:  { type: 'spki',  format: 'der' },
            privateKeyEncoding: { type: 'pkcs8', format: 'der' },
        });
        return {
            publicKey:     publicKey.toString('base64'),
            privateKeyEnc: this._encryptPrivateKey(privateKey),
        };
    }

    /**
     * Encrypt a DER-encoded private key buffer at rest using AES-256-GCM.
     *
     * Blob layout: `[12-byte IV][16-byte GCM tag][ciphertext]` — base64-encoded.
     *
     * @param {Buffer} privKeyDer — raw PKCS8 DER private key bytes
     * @returns {string} base64-encoded encrypted blob
     */
    _encryptPrivateKey(privKeyDer) {
        const iv      = crypto.randomBytes(12);
        const cipher  = crypto.createCipheriv('aes-256-gcm', this._getEncKey(), iv);
        const ct      = Buffer.concat([cipher.update(privKeyDer), cipher.final()]);
        const tag     = cipher.getAuthTag();
        return Buffer.concat([iv, tag, ct]).toString('base64');
    }

    /**
     * Decrypt an at-rest encrypted private key blob back to a DER Buffer.
     *
     * @param {string} enc — base64-encoded blob from `_encryptPrivateKey`
     * @returns {Buffer} raw PKCS8 DER private key bytes
     * @throws {Error} when the GCM auth tag does not verify
     */
    _decryptPrivateKey(enc) {
        const buf      = Buffer.from(enc, 'base64');
        const iv       = buf.subarray(0, 12);
        const tag      = buf.subarray(12, 28);
        const ct       = buf.subarray(28);
        const decipher = crypto.createDecipheriv('aes-256-gcm', this._getEncKey(), iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
    }

    /**
     * Encrypt a plaintext message using ECDH key agreement + AES-256-GCM.
     *
     * See the class-level documentation for the full protocol description.
     *
     * To self-encrypt (message only you can read), pass your own public key as
     * `recipientPubKeyB64` and the same keypair ID for both sender and recipient
     * in `serializePayload`.
     *
     * @param {string} message            — plaintext UTF-8 string
     * @param {string} senderPrivKeyEnc   — at-rest encrypted private key (DB value)
     * @param {string} recipientPubKeyB64 — base64 DER SPKI public key of the recipient
     * @returns {{ ct: string, iv: string, tag: string }} all values are base64
     */
    encryptMessage(message, senderPrivKeyEnc, recipientPubKeyB64) {
        const privDer = this._decryptPrivateKey(senderPrivKeyEnc);
        const pubDer  = Buffer.from(recipientPubKeyB64, 'base64');

        const shared = crypto.diffieHellman({
            privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
            publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
        });

        const aesKey = Buffer.from(
            crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v1'), 32),
        );

        const iv     = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
        const ct     = Buffer.concat([cipher.update(message, 'utf8'), cipher.final()]);
        const tag    = cipher.getAuthTag();

        return {
            ct:  ct.toString('base64'),
            iv:  iv.toString('base64'),
            tag: tag.toString('base64'),
        };
    }

    /**
     * Decrypt a payload produced by `encryptMessage`.
     *
     * Either the original sender or the recipient can decrypt — ECDH is
     * symmetric, so both parties derive the same shared secret from their own
     * private key and the other party's public key.
     *
     * @param {{ ct: string, iv: string, tag: string }} payload — all base64
     * @param {string} recipientPrivKeyEnc — at-rest encrypted private key of the decrypting party
     * @param {string} senderPubKeyB64     — base64 DER SPKI public key of the other party
     * @returns {string} plaintext UTF-8 string
     * @throws {Error} when the GCM auth tag does not verify (wrong key or tampered ciphertext)
     */
    decryptMessage(payload, recipientPrivKeyEnc, senderPubKeyB64) {
        const privDer = this._decryptPrivateKey(recipientPrivKeyEnc);
        const pubDer  = Buffer.from(senderPubKeyB64, 'base64');

        const shared = crypto.diffieHellman({
            privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
            publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
        });

        const aesKey   = Buffer.from(
            crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v1'), 32),
        );
        const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, Buffer.from(payload.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));

        return Buffer.concat([
            decipher.update(Buffer.from(payload.ct, 'base64')),
            decipher.final(),
        ]).toString('utf8');
    }

    /**
     * Serialize an encrypted payload to a compact JSON string suitable for
     * pasting into a Discord message.
     *
     * Format (version 1):
     * ```json
     * { "v":1, "s":"<senderKpId>", "r":"<recipientKpId>",
     *   "i":"<base64 IV>", "t":"<base64 tag>", "c":"<base64 ct>" }
     * ```
     * UUIDs are stored **without hyphens** to reduce character count.
     * When sender and recipient are the same keypair (self-encryption), `s` and
     * `r` will hold the same value.
     *
     * @param {string} senderKpId    — UUID of the sender's keypair
     * @param {string} recipientKpId — UUID of the recipient's keypair
     * @param {{ ct: string, iv: string, tag: string }} enc — encrypted payload
     * @returns {string} compact JSON string
     */
    serializePayload(senderKpId, recipientKpId, enc) {
        return JSON.stringify({
            v: 1,
            s: senderKpId.replace(/-/g, ''),
            r: recipientKpId.replace(/-/g, ''),
            i: enc.iv,
            t: enc.tag,
            c: enc.ct,
        });
    }

    /**
     * Deserialize a payload string produced by `serializePayload`.
     *
     * @param {string} str — compact JSON string
     * @returns {{ s: string, r: string, iv: string, tag: string, ct: string }}
     *   `s` and `r` are full UUID strings (with hyphens restored)
     * @throws {Error} on invalid JSON, unsupported version, or missing fields
     */
    deserializePayload(str) {
        const obj = JSON.parse(str);
        if (obj.v !== 1) throw new Error('Unsupported payload version');
        if (!obj.s || !obj.r || !obj.i || !obj.t || !obj.c) throw new Error('Malformed payload');

        const toUuid = h =>
            `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

        return {
            s:   toUuid(obj.s),
            r:   toUuid(obj.r),
            iv:  obj.i,
            tag: obj.t,
            ct:  obj.c,
        };
    }
}

module.exports = new CryptoUtil();
