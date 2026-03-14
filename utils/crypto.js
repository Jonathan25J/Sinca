const crypto = require('node:crypto');
require('dotenv').config();

/**
 * CryptoUtil — hybrid encryption for Sinca.
 *
 * ## Why hybrid encryption?
 * Asymmetric algorithms (like RSA or ECDH alone) are slow for large payloads.
 * Symmetric algorithms (like AES) are very fast but require both parties to
 * share a secret key upfront. Hybrid encryption gets the best of both worlds:
 *
 *   1. A fresh random **session key** (symmetric) is generated per message.
 *   2. The **session key** is encrypted ("wrapped") with a key derived from an
 *      asymmetric ECDH handshake — so only the intended parties can recover it.
 *   3. The actual **message** is encrypted with the fast symmetric session key.
 *
 * The receiver reverses the process: re-derive the ECDH wrap key → unwrap the
 * session key → decrypt the message.
 *
 * ## Per-message encryption protocol (v2)
 *
 * **Sender side:**
 * 1. Decrypt the sender's at-rest private key blob.
 * 2. ECDH(sender_private, recipient_public) → 32-byte raw shared secret.
 * 3. HKDF-SHA256(shared_secret, label="sinca-v2") → 32-byte key-wrap key.
 * 4. Generate a random 32-byte session key (fresh for every single message).
 * 5. AES-256-GCM(key=wrap_key, plaintext=session_key) → wrapped key
 *    `{ iv, tag, ct }`.
 * 6. AES-256-GCM(key=session_key, plaintext=message) → message cipher
 *    `{ iv, tag, ct }`.
 * 7. Assemble payload object and base64-encode it so keypair IDs and metadata
 *    are completely opaque to a casual observer.
 *
 * **Receiver side:**
 * 1. Base64-decode and JSON-parse the payload.
 * 2. ECDH(recipient_private, sender_public) → same shared secret (ECDH is
 *    symmetric).
 * 3. HKDF → same wrap key.
 * 4. AES-256-GCM decrypt wrapped key → recover session key.
 * 5. AES-256-GCM decrypt message ciphertext with session key → plaintext.
 *
 * ## Self-encryption
 * When `senderPrivKeyEnc` and `recipientPubKeyB64` belong to the same keypair
 * (i.e. you encrypt to yourself), step 2 still produces a valid (though
 * deterministic) shared secret so the round-trip works correctly.
 *
 * ## At-rest private key storage
 * Private keys are **never** stored in plaintext. The encrypted blob layout is:
 * `[12-byte IV | 16-byte GCM tag | ciphertext]`, base64-encoded. The
 * `KEY_ENCRYPTION_KEY` env var (64 hex chars = 32 bytes) is the wrapping key.
 *
 * ## Making changes
 * - `_getEncKey()`        — loads KEY_ENCRYPTION_KEY (cached after first call).
 * - `generateKeypair()`   — creates P-256 keypair; returns publicKey + encrypted privateKey.
 * - `encryptMessage()`    — hybrid encrypt; returns `{ wrappedKey, messageEnc }`.
 * - `decryptMessage()`    — hybrid decrypt; accepts the parsed payload object.
 * - `serializePayload()`  — assembles v2 JSON object and base64-encodes it.
 * - `deserializePayload()`— base64-decodes and parses; returns structured object.
 */
class CryptoUtil {

    /**
     * Lazily load and cache the 32-byte key-encryption key.
     * @returns {Buffer}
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
     * @returns {{ publicKey: string, privateKeyEnc: string }}
     *   `publicKey`     — base64 DER SPKI (safe to share / store in DB)
     *   `privateKeyEnc` — at-rest AES-256-GCM encrypted private key, base64-encoded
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
     * Encrypt a DER private key buffer at rest using AES-256-GCM.
     *
     * Blob layout: `[IV (12 bytes) | GCM auth tag (16 bytes) | ciphertext]`
     * — all concatenated and base64-encoded as a single string.
     *
     * @param {Buffer} privKeyDer — raw PKCS8 DER bytes
     * @returns {string} base64-encoded encrypted blob
     */
    _encryptPrivateKey(privKeyDer) {
        // iv (Initialisation Vector) — a random 12-byte nonce that ensures the
        // same key encrypted twice produces different ciphertexts. Never reuse.
        const iv = crypto.randomBytes(12);

        // cipher — the AES-256-GCM encryption engine, initialised with the
        // wrapping key and the fresh IV.
        const cipher = crypto.createCipheriv('aes-256-gcm', this._getEncKey(), iv);

        // ct (ciphertext) — the encrypted output bytes produced by the cipher.
        const ct  = Buffer.concat([cipher.update(privKeyDer), cipher.final()]);

        // tag (authentication tag) — a 16-byte MAC produced by GCM that lets
        // the decryptor verify the ciphertext was not tampered with.
        const tag = cipher.getAuthTag();

        return Buffer.concat([iv, tag, ct]).toString('base64');
    }

    /**
     * Decrypt an at-rest encrypted private key blob back to raw DER bytes.
     * @param {string} enc — base64-encoded blob from `_encryptPrivateKey`
     * @returns {Buffer} PKCS8 DER bytes
     */
    _decryptPrivateKey(enc) {
        const buf = Buffer.from(enc, 'base64');

        // Slice the concatenated blob back into its three parts.
        const iv  = buf.subarray(0, 12);   // first 12 bytes: the IV
        const tag = buf.subarray(12, 28);  // next 16 bytes: GCM auth tag
        const ct  = buf.subarray(28);      // remaining bytes: ciphertext

        const decipher = crypto.createDecipheriv('aes-256-gcm', this._getEncKey(), iv);
        // setAuthTag tells the decipher what tag to verify; it will throw if
        // the tag doesn't match (wrong key, corrupted data, tampered blob).
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
    }

    /**
     * Hybrid-encrypt a UTF-8 message.
     *
     * A fresh random session key is generated for every call, so each message
     * is protected by a unique symmetric key. The session key itself is wrapped
     * (encrypted) with a key derived from the sender/recipient ECDH handshake.
     *
     * @param {string} message            — plaintext UTF-8 string
     * @param {string} senderPrivKeyEnc   — at-rest encrypted private key (DB value)
     * @param {string} recipientPubKeyB64 — base64 DER SPKI public key of the recipient
     * @returns {{
     *   wrappedKey: { iv: string, tag: string, ct: string },
     *   messageEnc: { iv: string, tag: string, ct: string }
     * }} all values are base64-encoded
     */
    encryptMessage(message, senderPrivKeyEnc, recipientPubKeyB64) {
        const privDer = this._decryptPrivateKey(senderPrivKeyEnc);
        const pubDer  = Buffer.from(recipientPubKeyB64, 'base64');

        // shared — raw ECDH output: a point on the P-256 curve that only the
        // two keypair holders can reproduce (without it being transmitted). Asymmetric.
        const shared = crypto.diffieHellman({
            privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
            publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
        });

        // keyWrapKey — HKDF stretches the raw ECDH shared secret into a
        // uniformly distributed 32-byte AES key. The "sinca-v2" label makes
        // this key domain-separated from any other use of the same shared secret.
        const keyWrapKey = Buffer.from(
            crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v2'), 32),
        );

        // sessionKey — a completely random 32-byte symmetric key generated
        // fresh for every message. This is the key that actually encrypts the
        // message text; it is never transmitted in plaintext.
        const sessionKey = crypto.randomBytes(32);

        // --- Step 1: wrap (encrypt) the session key with the ECDH-derived key ---
        const wrapIv     = crypto.randomBytes(12); // unique IV for this wrapping operation
        const wrapCipher = crypto.createCipheriv('aes-256-gcm', keyWrapKey, wrapIv); //symmetric
        const wrapCt     = Buffer.concat([wrapCipher.update(sessionKey), wrapCipher.final()]);
        const wrapTag    = wrapCipher.getAuthTag();

        // --- Step 2: encrypt the message with the session key ---
        const msgIv     = crypto.randomBytes(12); // unique IV for this message encryption
        const msgCipher = crypto.createCipheriv('aes-256-gcm', sessionKey, msgIv); //symmetric
        // ct — ciphertext of the actual message bytes
        const msgCt     = Buffer.concat([msgCipher.update(message, 'utf8'), msgCipher.final()]);
        const msgTag    = msgCipher.getAuthTag();

        return {
            // wrappedKey contains the session key, encrypted with the ECDH-derived wrap key.
            wrappedKey: {
                iv:  wrapIv.toString('base64'),
                tag: wrapTag.toString('base64'),
                ct:  wrapCt.toString('base64'),
            },
            // messageEnc contains the actual message ciphertext.
            messageEnc: {
                iv:  msgIv.toString('base64'),
                tag: msgTag.toString('base64'),
                ct:  msgCt.toString('base64'),
            },
        };
    }

    /**
     * Hybrid-decrypt a payload produced by `encryptMessage`.
     *
     * Either the original sender or the recipient can call this — ECDH is
     * symmetric so both parties derive the same `keyWrapKey`.
     *
     * @param {{ key: { iv, tag, ct }, msg: { iv, tag, ct } }} parsed
     *   — structured payload from `deserializePayload`
     * @param {string} recipientPrivKeyEnc — encrypted private key of the decrypting party
     * @param {string} senderPubKeyB64     — base64 DER SPKI public key of the other party
     * @returns {string} plaintext UTF-8 string
     * @throws {Error} if any GCM auth tag fails (wrong key or tampered data)
     */
    decryptMessage(parsed, recipientPrivKeyEnc, senderPubKeyB64) {
        const privDer = this._decryptPrivateKey(recipientPrivKeyEnc);
        const pubDer  = Buffer.from(senderPubKeyB64, 'base64');

        // Re-derive the same ECDH shared secret the sender used.
        const shared = crypto.diffieHellman({
            privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
            publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
        });

        // Produce the same keyWrapKey as during encryption.
        const keyWrapKey = Buffer.from(
            crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v2'), 32),
        );

        // --- Step 1: unwrap (decrypt) the session key ---
        const wrapDecipher = crypto.createDecipheriv(
            'aes-256-gcm',
            keyWrapKey,
            Buffer.from(parsed.key.iv, 'base64'), // iv — the IV used when wrapping
        );
        wrapDecipher.setAuthTag(Buffer.from(parsed.key.tag, 'base64'));
        // sessionKey — the recovered random symmetric key for this message
        const sessionKey = Buffer.concat([
            wrapDecipher.update(Buffer.from(parsed.key.ct, 'base64')),
            wrapDecipher.final(),
        ]);

        // --- Step 2: decrypt the message with the recovered session key ---
        const msgDecipher = crypto.createDecipheriv(
            'aes-256-gcm',
            sessionKey,
            Buffer.from(parsed.msg.iv, 'base64'), // iv — the IV used when encrypting the message
        );
        msgDecipher.setAuthTag(Buffer.from(parsed.msg.tag, 'base64'));
        // Return the decrypted plaintext as a UTF-8 string.
        return Buffer.concat([
            msgDecipher.update(Buffer.from(parsed.msg.ct, 'base64')),
            msgDecipher.final(),
        ]).toString('utf8');
    }

    /**
     * Serialize a payload to an opaque base64 string.
     *
     * The inner JSON structure (v2):
     * ```json
     * { "v":2, "s":"<senderKpId>", "r":"<recipientKpId>",
     *   "k":{"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "m":{"i":"<IV>","t":"<tag>","c":"<ct>"} }
     * ```
     * `k` = wrapped session key, `m` = message ciphertext. UUIDs are stored
     * without hyphens. The whole JSON is then base64-encoded so the payload
     * appears as an opaque string — keypair IDs and metadata are not visible
     * at a glance.
     *
     * @param {string} senderKpId    — UUID of the sender's keypair
     * @param {string} recipientKpId — UUID of the recipient's keypair
     * @param {{ wrappedKey: object, messageEnc: object }} enc — from `encryptMessage`
     * @returns {string} opaque base64 string
     */
    serializePayload(senderKpId, recipientKpId, enc) {
        const json = JSON.stringify({
            v: 2,
            s: senderKpId.replace(/-/g, ''),
            r: recipientKpId.replace(/-/g, ''),
            // k = wrapped session key components
            k: { i: enc.wrappedKey.iv, t: enc.wrappedKey.tag, c: enc.wrappedKey.ct },
            // m = encrypted message components
            m: { i: enc.messageEnc.iv, t: enc.messageEnc.tag, c: enc.messageEnc.ct },
        });
        // Base64-encode the entire JSON so the raw UUIDs and field names are
        // not readable at a glance.
        return Buffer.from(json).toString('base64');
    }

    /**
     * Deserialize an opaque payload string produced by `serializePayload`.
     *
     * @param {string} str — base64-encoded payload from `serializePayload`
     * @returns {{
     *   s: string, r: string,
     *   key: { iv: string, tag: string, ct: string },
     *   msg: { iv: string, tag: string, ct: string }
     * }} `s` and `r` are full UUID strings (hyphens restored)
     * @throws {Error} on invalid base64, unsupported version, or missing fields
     */
    deserializePayload(str) {
        // base64-decode back to JSON, then parse.
        const obj = JSON.parse(Buffer.from(str, 'base64').toString('utf8'));
        if (obj.v !== 2) throw new Error('Unsupported payload version');
        if (!obj.s || !obj.r || !obj.k || !obj.m) throw new Error('Malformed payload');
        if (!obj.k.i || !obj.k.t || !obj.k.c)     throw new Error('Malformed wrapped key');
        if (!obj.m.i || !obj.m.t || !obj.m.c)     throw new Error('Malformed message cipher');

        // Restore hyphens in the UUID strings.
        const toUuid = h =>
            `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

        return {
            s: toUuid(obj.s),
            r: toUuid(obj.r),
            // key = wrapped session key; passed directly to decryptMessage
            key: { iv: obj.k.i, tag: obj.k.t, ct: obj.k.c },
            // msg = message ciphertext; passed directly to decryptMessage
            msg: { iv: obj.m.i, tag: obj.m.t, ct: obj.m.c },
        };
    }
}

module.exports = new CryptoUtil();
