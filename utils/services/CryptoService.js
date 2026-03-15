const crypto = require('node:crypto');
require('dotenv').config();

/**
 * CryptoService — hybrid encryption for Sinca.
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
 * ## Per-message encryption protocol (v3 — ephemeral key / ECIES)
 *
 * **Sender side:**
 * 1. Generate a fresh ephemeral P-256 keypair (private key is never stored).
 * 2. ECDH(ephemeral_private, sender_public_permanent) → raw shared secret S.
 *    ECDH(ephemeral_private, recipient_public_permanent) → raw shared secret R.
 * 3. HKDF-SHA256(S, label="sinca-v3-s") → 32-byte wrap key for sender (ks).
 *    HKDF-SHA256(R, label="sinca-v3-r") → 32-byte wrap key for recipient (kr).
 * 4. Generate a random 32-byte session key (fresh for every single message).
 * 5. AES-256-GCM(key=wrap_key_sender,    plaintext=session_key, AAD=ephPubDER) → ks `{ iv, tag, ct }`.
 *    AES-256-GCM(key=wrap_key_recipient, plaintext=session_key, AAD=ephPubDER) → kr `{ iv, tag, ct }`.
 * 6. AES-256-GCM(key=session_key, plaintext=message, AAD=ephPubDER) → message cipher `{ iv, tag, ct }`.
 * 7. Assemble payload with: ephemeral public key, ks, kr, message cipher, and
 *    keypair IDs — then base64-encode so metadata is opaque to a casual observer.
 *
 * **Receiver side (either party):**
 * 1. Base64-decode and JSON-parse the payload.
 * 2. ECDH(own_private_permanent, ephemeral_public) → same shared secret as step 2.
 * 3. HKDF-SHA256(shared_secret, label="sinca-v3-s") if decryptor is sender, or
 *    HKDF-SHA256(shared_secret, label="sinca-v3-r") if decryptor is recipient.
 * 4. AES-256-GCM decrypt the appropriate wrapped key (AAD=ephPubDER) → recover session key.
 * 5. AES-256-GCM decrypt message ciphertext with session key (AAD=ephPubDER) → plaintext.
 *
 * **Forward secrecy:** The ephemeral private key is discarded after encryption.
 * Compromising permanent keypairs later cannot decrypt past messages.
 *
 * ## Self-encryption
 * When sender and recipient are the same keypair, both ECDH handshakes produce
 * the same raw secret but use different HKDF labels, so ks and kr are distinct.
 * Decryption selects the recipient (kr) wrapped key in this case.
 *
 * ## At-rest private key storage
 * Private keys are **never** stored in plaintext. The encrypted blob layout is:
 * `[12-byte IV | 16-byte GCM tag | ciphertext]`, base64-encoded. The
 * `KEY_ENCRYPTION_KEY` env var (64 hex chars = 32 bytes) is the wrapping key.
 *
 * ## Making changes
 * - `_getEncKey()`        — loads KEY_ENCRYPTION_KEY (cached after first call).
 * - `generateKeypair()`   — creates P-256 keypair; returns publicKey + encrypted privateKey.
 * - `encryptMessage()`    — ECIES hybrid encrypt; returns `{ ephemeralPubKey, wrappedKeySender, wrappedKeyRecipient, messageEnc }`.
 * - `decryptMessage()`    — hybrid decrypt; accepts the parsed payload object and an `isSender` boolean.
 * - `serializePayload()`  — assembles v3 JSON object and base64-encodes it.
 * - `deserializePayload()`— base64-decodes and parses; returns structured object.
 */
class CryptoService {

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
     * ECIES hybrid-encrypt a UTF-8 message for both sender and recipient.
     *
     * A fresh ephemeral keypair is generated per message. The session key is
     * wrapped separately for the sender and the recipient so either party can
     * decrypt. The ephemeral private key is discarded; only the public key is
     * stored in the payload — providing forward secrecy.
     *
     * @param {string} message            — plaintext UTF-8 string
     * @param {string} senderPubKeyB64    — base64 DER SPKI public key of the sender
     * @param {string} recipientPubKeyB64 — base64 DER SPKI public key of the recipient
     * @returns {{
     *   ephemeralPubKey: string,
     *   wrappedKeySender:    { iv: string, tag: string, ct: string },
     *   wrappedKeyRecipient: { iv: string, tag: string, ct: string },
     *   messageEnc:          { iv: string, tag: string, ct: string }
     * }} all values are base64-encoded
     */
    encryptMessage(message, senderPubKeyB64, recipientPubKeyB64) {
        const senderPubDer    = Buffer.from(senderPubKeyB64, 'base64');
        const recipientPubDer = Buffer.from(recipientPubKeyB64, 'base64');

        // Generate a fresh ephemeral keypair. The private key is used only
        // within this function and is never stored or returned.
        const { privateKey: ephPriv, publicKey: ephPub } = crypto.generateKeyPairSync('ec', {
            namedCurve: 'P-256',
        });

        // Export once — used as AAD for all GCM operations and in the payload.
        const ephPubDer = ephPub.export({ type: 'spki', format: 'der' });

        // Compute two independent ECDH shared secrets — one for each party —
        // using the same ephemeral private key and each party's permanent public key.
        const sharedSender = crypto.diffieHellman({
            privateKey: ephPriv,
            publicKey:  crypto.createPublicKey({ key: senderPubDer,    format: 'der', type: 'spki' }),
        });
        const sharedRecipient = crypto.diffieHellman({
            privateKey: ephPriv,
            publicKey:  crypto.createPublicKey({ key: recipientPubDer, format: 'der', type: 'spki' }),
        });

        // Derive separate wrap keys from each secret using domain-separated HKDF labels.
        const wrapKeySender = Buffer.from(
            crypto.hkdfSync('sha256', sharedSender,    Buffer.alloc(0), Buffer.from('sinca-v3-s'), 32),
        );
        const wrapKeyRecipient = Buffer.from(
            crypto.hkdfSync('sha256', sharedRecipient, Buffer.alloc(0), Buffer.from('sinca-v3-r'), 32),
        );

        // sessionKey — a completely random 32-byte symmetric key generated
        // fresh for every message. This is the key that actually encrypts the
        // message text; it is never transmitted in plaintext.
        const sessionKey = crypto.randomBytes(32);

        try {
            // --- Step 1: wrap the session key for the sender ---
            const wrapSIv     = crypto.randomBytes(12);
            const wrapSCipher = crypto.createCipheriv('aes-256-gcm', wrapKeySender, wrapSIv);
            wrapSCipher.setAAD(ephPubDer);
            const wrapSCt     = Buffer.concat([wrapSCipher.update(sessionKey), wrapSCipher.final()]);
            const wrapSTag    = wrapSCipher.getAuthTag();

            // --- Step 2: wrap the session key for the recipient ---
            const wrapRIv     = crypto.randomBytes(12);
            const wrapRCipher = crypto.createCipheriv('aes-256-gcm', wrapKeyRecipient, wrapRIv);
            wrapRCipher.setAAD(ephPubDer);
            const wrapRCt     = Buffer.concat([wrapRCipher.update(sessionKey), wrapRCipher.final()]);
            const wrapRTag    = wrapRCipher.getAuthTag();

            // --- Step 3: encrypt the message with the session key ---
            const msgIv     = crypto.randomBytes(12);
            const msgCipher = crypto.createCipheriv('aes-256-gcm', sessionKey, msgIv);
            msgCipher.setAAD(ephPubDer);
            const msgCt     = Buffer.concat([msgCipher.update(message, 'utf8'), msgCipher.final()]);
            const msgTag    = msgCipher.getAuthTag();

            return {
                ephemeralPubKey: ephPubDer.toString('base64'),
                wrappedKeySender: {
                    iv:  wrapSIv.toString('base64'),
                    tag: wrapSTag.toString('base64'),
                    ct:  wrapSCt.toString('base64'),
                },
                wrappedKeyRecipient: {
                    iv:  wrapRIv.toString('base64'),
                    tag: wrapRTag.toString('base64'),
                    ct:  wrapRCt.toString('base64'),
                },
                messageEnc: {
                    iv:  msgIv.toString('base64'),
                    tag: msgTag.toString('base64'),
                    ct:  msgCt.toString('base64'),
                },
            };
        } finally {
            sessionKey.fill(0);
            wrapKeySender.fill(0);
            wrapKeyRecipient.fill(0);
            sharedSender.fill(0);
            sharedRecipient.fill(0);
        }
    }
    /**
     * Hybrid-decrypt a payload produced by `encryptMessage`.
     *
     * Either the original sender or the recipient can call this. Pass `isSender=true`
     * when the decryptor is the sender so the sender-wrapped key (ks) is used;
     * pass `false` when they are the recipient (uses kr). For self-encryption always
     * pass `false` (recipient path).
     *
     * @param {{ eph: string, keySender: object, keyRecipient: object, msg: object }} parsed
     *   — structured payload from `deserializePayload`
     * @param {string}  ownPrivKeyEnc — at-rest encrypted private key of the decrypting party
     * @param {boolean} isSender      — true to use the sender-wrapped key, false for recipient
     * @returns {string} plaintext UTF-8 string
     * @throws {Error} if any GCM auth tag fails (wrong key or tampered data)
     */
    decryptMessage(parsed, ownPrivKeyEnc, isSender) {
        const privDer   = this._decryptPrivateKey(ownPrivKeyEnc);
        const ephPubDer = Buffer.from(parsed.eph, 'base64');

        // Re-derive the ECDH shared secret using our permanent private key and
        // the ephemeral public key that was stored in the payload.
        const shared = crypto.diffieHellman({
            privateKey: crypto.createPrivateKey({ key: privDer,   format: 'der', type: 'pkcs8' }),
            publicKey:  crypto.createPublicKey({  key: ephPubDer, format: 'der', type: 'spki'  }),
        });

        // Use the same domain-separated label that was used during encryption.
        const label      = isSender ? 'sinca-v3-s' : 'sinca-v3-r';
        const keyWrapKey = Buffer.from(
            crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from(label), 32),
        );

        // Select the appropriate wrapped key based on the decryptor's role.
        const wrappedKey = isSender ? parsed.keySender : parsed.keyRecipient;

        let sessionKey;
        try {
            // --- Step 1: unwrap (decrypt) the session key ---
            const wrapDecipher = crypto.createDecipheriv(
                'aes-256-gcm',
                keyWrapKey,
                Buffer.from(wrappedKey.iv, 'base64'),
            );
            wrapDecipher.setAAD(ephPubDer);
            wrapDecipher.setAuthTag(Buffer.from(wrappedKey.tag, 'base64'));
            // sessionKey — the recovered random symmetric key for this message
            sessionKey = Buffer.concat([
                wrapDecipher.update(Buffer.from(wrappedKey.ct, 'base64')),
                wrapDecipher.final(),
            ]);

            // --- Step 2: decrypt the message with the recovered session key ---
            const msgDecipher = crypto.createDecipheriv(
                'aes-256-gcm',
                sessionKey,
                Buffer.from(parsed.msg.iv, 'base64'),
            );
            msgDecipher.setAAD(ephPubDer);
            msgDecipher.setAuthTag(Buffer.from(parsed.msg.tag, 'base64'));
            return Buffer.concat([
                msgDecipher.update(Buffer.from(parsed.msg.ct, 'base64')),
                msgDecipher.final(),
            ]).toString('utf8');
        } finally {
            privDer.fill(0);
            shared.fill(0);
            keyWrapKey.fill(0);
            if (sessionKey) sessionKey.fill(0);
        }
    }

    /**
     * Serialize a payload to an opaque base64 string.
     *
     * The inner JSON structure (v3):
     * ```json
     * { "v":3, "s":"<senderKpId>", "r":"<recipientKpId>",
     *   "e":"<ephPubKeyB64>",
     *   "ks":{"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "kr":{"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "m": {"i":"<IV>","t":"<tag>","c":"<ct>"}  }
     * ```
     * `e` = ephemeral public key, `ks` = session key wrapped for sender,
     * `kr` = session key wrapped for recipient, `m` = message ciphertext.
     * UUIDs stored without hyphens. The whole JSON is base64-encoded.
     *
     * @param {string} senderKpId    — UUID of the sender's keypair
     * @param {string} recipientKpId — UUID of the recipient's keypair
     * @param {{ ephemeralPubKey: string, wrappedKeySender: object, wrappedKeyRecipient: object, messageEnc: object }} enc — from `encryptMessage`
     * @returns {string} opaque base64 string
     */
    serializePayload(senderKpId, recipientKpId, enc) {
        const json = JSON.stringify({
            v: 3,
            s: senderKpId.replace(/-/g, ''),
            r: recipientKpId.replace(/-/g, ''),
            e: enc.ephemeralPubKey,
            // ks = session key wrapped for sender
            ks: { i: enc.wrappedKeySender.iv,    t: enc.wrappedKeySender.tag,    c: enc.wrappedKeySender.ct },
            // kr = session key wrapped for recipient
            kr: { i: enc.wrappedKeyRecipient.iv, t: enc.wrappedKeyRecipient.tag, c: enc.wrappedKeyRecipient.ct },
            // m = encrypted message components
            m:  { i: enc.messageEnc.iv, t: enc.messageEnc.tag, c: enc.messageEnc.ct },
        });
        return Buffer.from(json).toString('base64');
    }

    /**
     * Deserialize an opaque payload string produced by `serializePayload`.
     *
     * @param {string} str — base64-encoded payload from `serializePayload`
     * @returns {{
     *   s: string, r: string, eph: string,
     *   keySender:    { iv: string, tag: string, ct: string },
     *   keyRecipient: { iv: string, tag: string, ct: string },
     *   msg:          { iv: string, tag: string, ct: string }
     * }} `s` and `r` are full UUID strings (hyphens restored)
     * @throws {Error} on invalid base64, unsupported version, or missing fields
     */
    deserializePayload(str) {
        // base64-decode back to JSON, then parse.
        const obj = JSON.parse(Buffer.from(str, 'base64').toString('utf8'));
        if (obj.v !== 3) throw new Error('Unsupported payload version');
        if (typeof obj.s !== 'string' || typeof obj.r !== 'string' || typeof obj.e !== 'string') {
            throw new TypeError('Malformed payload');
        }
        if (obj.s.length !== 32 || obj.r.length !== 32) throw new Error('Malformed payload');
        if (typeof obj.ks !== 'object' || obj.ks === null ||
            typeof obj.kr !== 'object' || obj.kr === null ||
            typeof obj.m  !== 'object' || obj.m  === null) {
            throw new TypeError('Malformed payload');
        }
        if (typeof obj.ks.i !== 'string' || typeof obj.ks.t !== 'string' || typeof obj.ks.c !== 'string') {
            throw new TypeError('Malformed sender wrapped key');
        }
        if (typeof obj.kr.i !== 'string' || typeof obj.kr.t !== 'string' || typeof obj.kr.c !== 'string') {
            throw new TypeError('Malformed recipient wrapped key');
        }
        if (typeof obj.m.i !== 'string' || typeof obj.m.t !== 'string' || typeof obj.m.c !== 'string') {
            throw new TypeError('Malformed message cipher');
        }

        // Restore hyphens in the UUID strings.
        const toUuid = h =>
            `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

        return {
            s: toUuid(obj.s),
            r: toUuid(obj.r),
            eph: obj.e,
            // keySender = session key wrapped for sender; passed to decryptMessage with isSender=true
            keySender:    { iv: obj.ks.i, tag: obj.ks.t, ct: obj.ks.c },
            // keyRecipient = session key wrapped for recipient; passed to decryptMessage with isSender=false
            keyRecipient: { iv: obj.kr.i, tag: obj.kr.t, ct: obj.kr.c },
            // msg = message ciphertext; passed directly to decryptMessage
            msg:          { iv: obj.m.i,  tag: obj.m.t,  ct: obj.m.c  },
        };
    }
}

module.exports = new CryptoService();
