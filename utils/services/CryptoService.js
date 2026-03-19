const crypto = require('node:crypto');
const logger = require('../../logger.js');
const constantProvisioning = require('../provisioning/ConstantProvisioning.js');

/** Maximum allowed length of a base64-encoded payload string passed to `deserializePayload`. */
const MAX_PAYLOAD_B64_LEN = 8192;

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
 * ## Per-message encryption protocol (v5 — X25519/ECIES with Ed25519 sender authentication)
 *
 * **Sender side:**
 * 1. Generate a fresh ephemeral X25519 keypair (private key is never stored).
 * 2. ECDH(ephemeral_private, sender_public_permanent) → raw shared secret S.
 *    ECDH(ephemeral_private, recipient_public_permanent) → raw shared secret R.
 * 3. HKDF-SHA256(S, salt=SHA256(ephPubDer), label="sinca:v5:wrap:sender")    → 32-byte wrap key for sender (ks).
 *    HKDF-SHA256(R, salt=SHA256(ephPubDer), label="sinca:v5:wrap:recipient") → 32-byte wrap key for recipient (kr).
 * 4. Generate a random 32-byte session key (fresh for every single message).
 * 5. AES-256-GCM(key=wrap_key_sender,    plaintext=session_key, AAD=envelope) → ks `{ iv, tag, ct }`.
 *    AES-256-GCM(key=wrap_key_recipient, plaintext=session_key, AAD=envelope) → kr `{ iv, tag, ct }`.
 * 6. AES-256-GCM(key=session_key, plaintext=message, AAD=envelope) → message cipher `{ iv, tag, ct }`.
 * 7. Ed25519(sender_signing_private_key, payload_without_sig) → signature (sig).
 * 8. Assemble final payload adding sig — then base64-encode so metadata is opaque.
 *
 * The AAD (envelope) is a canonical JSON buffer binding v, s, r, e together so
 * that any manipulation of sender/recipient IDs is detected by GCM.
 *
 * **Receiver side (either party):**
 * 1. Base64-decode and JSON-parse the payload.
 * 2. ECDH(own_private_permanent, ephemeral_public) → same shared secret as step 2.
 * 3. HKDF-SHA256(shared_secret, salt=SHA256(ephPubDer), label="sinca:v5:wrap:sender")    if decryptor is sender, or
 *    HKDF-SHA256(shared_secret, salt=SHA256(ephPubDer), label="sinca:v5:wrap:recipient") if decryptor is recipient.
 * 4. Rebuild the compact payload (v, s, r, e, ks, kr, m) from the parsed fields.
 * 5. Verify the Ed25519 signature (sig) over the full payload using the sender's signing public key.
 * 6. AES-256-GCM decrypt the appropriate wrapped key (AAD=envelope) → recover session key.
 * 7. AES-256-GCM decrypt message ciphertext with session key (AAD=envelope) → plaintext.
 *
 * ## Security properties
 * - **Confidentiality**: AES-256-GCM protects message and wrapped keys.
 * - **Integrity**: GCM auth tags cover ciphertext and AAD envelope (v, s, r, e).
 *   Manipulation of sender/recipient IDs is detectable.
 * - **Stateless decryption**: Both sender and recipient can decrypt independently
 *   using only their long-term private key and the payload.
 * - **Sender authentication**: The entire payload (excluding the signature field)
 *   is signed with the sender's long-term Ed25519 private key after all ciphertexts
 *   are computed. The signature is stored in the payload and verified against the
 *   sender's signing public key before decryption begins. This proves the payload was
 *   produced by the holder of the sender's signing private key and covers the
 *   integrity of the ciphertexts.
 * - **No forward secrecy**: The ephemeral private key is discarded immediately
 *   after encryption. However, decryption requires the long-term private key of
 *   either the sender or recipient. Compromise of either long-term private key
 *   allows decryption of past messages — this is a deliberate trade-off that
 *   enables stateless decryption by both parties. Double Ratchet or similar
 *   ratcheting schemes are not used;
 * - **Known memory limitation**: Sensitive key material is zeroed from Buffer
 *   objects in `finally` blocks after use. However, `CryptoKey` objects created
 *   via `crypto.createPrivateKey()` / `crypto.createPublicKey()` may retain key
 *   material internally in V8 heap memory beyond the lifetime of those Buffers.
 *   This is an inherent limitation of the Node.js crypto API and cannot be
 *   worked around from user-land JavaScript.
 *
 * ## Self-encryption
 * When sender and recipient are the same keypair, both ECDH handshakes produce
 * the same raw secret but use different HKDF labels, so ks and kr are distinct.
 * Decryption selects the recipient (kr) wrapped key in this case.
 *
 * ## At-rest private key storage
 * Private keys are **never** stored in plaintext. The encrypted blob layout is:
 * `[1-byte version (0x01) | 12-byte IV | 16-byte GCM tag | ciphertext]`, base64-encoded. The
 * `KEY_ENCRYPTION_KEY` env var (64 hex chars = 32 bytes) is the wrapping key. The version byte
 * enables future key rewrapping without breaking the stored format.
 *
 * ## Making changes
 * - `_getEncKey()`          — loads KEY_ENCRYPTION_KEY (cached after first call).
 * - `_buildEnvelopeAAD()`      — builds the canonical AAD buffer for GCM operations.
 * - `_buildSigningPayload()`   — assembles the canonical signing payload buffer; shared by `encryptMessage` and `decryptMessage` to eliminate key-order drift.
 * - `generateKeypair()`        — creates X25519 + Ed25519 keypair pair; returns publicKey, privateKeyEnc, signingPublicKey, signingPrivateKeyEnc.
 * - `encryptMessage()`         — ECIES hybrid encrypt; accepts an options object; returns `{ ephemeralPubKey, wrappedKeySender, wrappedKeyRecipient, messageEnc, sig }`.
 * - `decryptMessage()`      — hybrid decrypt; accepts the parsed payload, `ownPrivKeyEnc`, `isSender`, and `senderSigningPubKeyB64`.
 * - `serializePayload()`    — assembles v5 JSON object and base64-encodes it.
 * - `deserializePayload()`  — base64-decodes and parses; returns structured object.
 */

/**
 * Decode a named field from base64, strictly validating the input.
 * Uses canonical round-trip check to reject non-canonical padding or characters.
 * @param {string} name  — field name for error messages
 * @param {string} value — base64 string
 * @returns {Buffer}
 */
function b64(name, value) {
    if (typeof value !== 'string') throw new TypeError(`${name} must be a base64 string`);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) {
        throw new Error(`${name} is not valid base64`);
    }
    const buf = Buffer.from(value, 'base64');
    if (buf.length === 0) throw new Error(`${name} is empty`);
    if (buf.toString('base64') !== value) {
        throw new Error(`${name} is not canonical base64`);
    }
    return buf;
}

/**
 * Assert that a Buffer has an exact byte length.
 * @param {string} name — field name for error messages
 * @param {Buffer} buf
 * @param {number} len  — required byte length
 * @returns {Buffer}
 */
function requireLen(name, buf, len) {
    if (buf.length !== len) throw new Error(`${name} must be ${len} bytes, got ${buf.length}`);
    return buf;
}

class CryptoService {

    /**
     * Lazily load and cache the 32-byte key-encryption key.
     * @returns {Buffer}
     */
    _getEncKey() {
        if (this._encKey) return this._encKey;
        const hex = process.env.KEY_ENCRYPTION_KEY;
        if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
            throw new Error('KEY_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
        }
        const key = Buffer.from(hex, 'hex');
        if (key.length !== 32) throw new Error('KEY_ENCRYPTION_KEY decoded length invalid');
        this._encKey = key;
        // Remove the raw secret from the process environment so it is not accessible
        // to child processes, serialized env dumps, or accidental logging.
        delete process.env.KEY_ENCRYPTION_KEY;
        return this._encKey;
    }

    /**
     * Build the canonical AAD envelope for all GCM operations in a message.
     * Uses a deterministic semicolon-separated string to bind v, s, r, and the
     * ephemeral public key so that any manipulation of those fields is detected
     * by GCM auth tags.
     *
     * @param {string} senderKpId    — UUID of the sender's keypair (with or without hyphens)
     * @param {string} recipientKpId — UUID of the recipient's keypair (with or without hyphens)
     * @param {Buffer} ephPubDer     — ephemeral public key DER bytes
     * @param {number} [version=5]   — protocol version
     * @returns {Buffer}
     */
    _buildEnvelopeAAD(senderKpId, recipientKpId, ephPubDer, version = 5) {
        const s = senderKpId.replace(/-/g, '');
        const r = recipientKpId.replace(/-/g, '');
        const e = ephPubDer.toString('base64');
        return Buffer.from(`v=${version};s=${s};r=${r};e=${e}`, 'utf8');
    }

    /**
     * Generate a new X25519 + Ed25519 keypair pair.
     * @returns {{ publicKey: string, privateKeyEnc: string, signingPublicKey: string, signingPrivateKeyEnc: string }}
     *   `publicKey`            — base64 DER SPKI X25519 key (for ECDH encryption/decryption)
     *   `privateKeyEnc`        — at-rest AES-256-GCM encrypted X25519 private key, base64-encoded
     *   `signingPublicKey`     — base64 DER SPKI Ed25519 key (for signature verification)
     *   `signingPrivateKeyEnc` — at-rest AES-256-GCM encrypted Ed25519 signing private key, base64-encoded
     */
    generateKeypair() {
        const { publicKey: encPub, privateKey: encPriv } = crypto.generateKeyPairSync('x25519', {
            publicKeyEncoding:  { type: 'spki',  format: 'der' },
            privateKeyEncoding: { type: 'pkcs8', format: 'der' },
        });
        const { publicKey: sigPub, privateKey: sigPriv } = crypto.generateKeyPairSync('ed25519', {
            publicKeyEncoding:  { type: 'spki',  format: 'der' },
            privateKeyEncoding: { type: 'pkcs8', format: 'der' },
        });
        return {
            publicKey:            encPub.toString('base64'),
            privateKeyEnc:        this._encryptPrivateKey(encPriv),
            signingPublicKey:     sigPub.toString('base64'),
            signingPrivateKeyEnc: this._encryptPrivateKey(sigPriv),
        };
    }

    /**
     * Encrypt a DER private key buffer at rest using AES-256-GCM.
     *
     * Blob layout: `[version (1 byte, 0x01) | IV (12 bytes) | GCM auth tag (16 bytes) | ciphertext]`
     * — all concatenated and base64-encoded as a single string. The version byte enables
     * future key rewrapping without breaking the stored format.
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

        // Prepend version byte (0x01) to enable future key rewrapping.
        return Buffer.concat([Buffer.from([0x01]), iv, tag, ct]).toString('base64');
    }

    /**
     * Decrypt an at-rest encrypted private key blob back to raw DER bytes.
     *
     * Expects the versioned blob layout from `_encryptPrivateKey`:
     * `[version (1 byte, 0x01) | IV (12 bytes) | GCM auth tag (16 bytes) | ciphertext]`
     *
     * @param {string} enc — base64-encoded blob from `_encryptPrivateKey`
     * @returns {Buffer} PKCS8 DER bytes
     */
    _decryptPrivateKey(enc) {
        const buf = b64('enc', enc);

        // Minimum: version(1) + IV(12) + tag(16) + at least 1 ciphertext byte = 30.
        if (buf.length < 30) {
            throw new Error('Encrypted private key blob malformed');
        }

        const version = buf[0];
        if (version !== 0x01) throw new Error(`Unsupported encrypted key version: ${version}`);

        // Slice the blob back into its parts (all offsets shifted by 1 for version byte).
        const iv  = buf.subarray(1, 13);   // 12 bytes: the IV
        const tag = buf.subarray(13, 29);  // 16 bytes: GCM auth tag
        const ct  = buf.subarray(29);      // remaining bytes: ciphertext

        const decipher = crypto.createDecipheriv('aes-256-gcm', this._getEncKey(), iv);
        // setAuthTag tells the decipher what tag to verify; it will throw if
        // the tag doesn't match (wrong key, corrupted data, tampered blob).
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
    }

    /**
     * Encrypt a plaintext buffer with AES-256-GCM.
     * @param {Buffer} key       — 32-byte symmetric key
     * @param {Buffer} plaintext — data to encrypt
     * @param {Buffer} aad       — additional authenticated data
     * @returns {{ iv: string, tag: string, ct: string }} base64-encoded fields
     */
    _aesGcmEncrypt(key, plaintext, aad) {
        requireLen('key', key, 32);

        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        cipher.setAAD(aad);
        const ct  = Buffer.concat([cipher.update(plaintext), cipher.final()]);
        const tag = cipher.getAuthTag();

        return { iv: iv.toString('base64'), tag: tag.toString('base64'), ct: ct.toString('base64') };
    }

    /**
     * Decrypt a ciphertext buffer with AES-256-GCM.
     * @param {Buffer} key — 32-byte symmetric key
     * @param {Buffer} iv  — 12-byte initialisation vector
     * @param {Buffer} tag — 16-byte GCM auth tag
     * @param {Buffer} ct  — ciphertext bytes
     * @param {Buffer} aad — additional authenticated data
     * @returns {Buffer} plaintext bytes
     */
    _aesGcmDecrypt(key, iv, tag, ct, aad) {
        requireLen('key', key, 32);

        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAAD(aad);
        decipher.setAuthTag(tag);

        return Buffer.concat([decipher.update(ct), decipher.final()]);
    }

    /**
     * Assemble the canonical signing payload buffer for Ed25519 sign and verify.
     * Using a single method for both operations makes key-order drift between
     * `encryptMessage` and `decryptMessage` impossible.
     *
     * @param {string} s  — sender UUID without hyphens
     * @param {string} r  — recipient UUID without hyphens
     * @param {string} e  — ephemeral public key, base64
     * @param {{ i: string, t: string, c: string }} ks — sender wrapped key components
     * @param {{ i: string, t: string, c: string }} kr — recipient wrapped key components
     * @param {{ i: string, t: string, c: string }} m  — message ciphertext components
     * @returns {Buffer}
     */
    _buildSigningPayload(s, r, e, ks, kr, m) {
        // Key order is fixed explicitly to guarantee canonical JSON regardless of
        // how ks, kr, and m were constructed by the caller.
        return Buffer.from(JSON.stringify({
            v: 5, s, r, e,
            ks: { i: ks.i, t: ks.t, c: ks.c },
            kr: { i: kr.i, t: kr.t, c: kr.c },
            m:  { i: m.i,  t: m.t,  c: m.c  },
        }));
    }

    /**
     * ECIES hybrid-encrypt a UTF-8 message for both sender and recipient.
     *
     * A fresh ephemeral keypair is generated per message. The session key is
     * wrapped separately for the sender and the recipient so either party can
     * decrypt. The ephemeral private key is discarded after encryption; only
     * its public key is stored in the payload.
     *
     * @param {object} opts
     * @param {string} opts.message                 — plaintext UTF-8 string (max MAX_PLAINTEXT_LEN chars)
     * @param {string} opts.senderKpId              — UUID of the sender's keypair
     * @param {string} opts.recipientKpId           — UUID of the recipient's keypair
     * @param {string} opts.senderPubKeyB64         — base64 DER SPKI X25519 public key of the sender (for ECDH)
     * @param {string} opts.recipientPubKeyB64      — base64 DER SPKI X25519 public key of the recipient (for ECDH)
     * @param {string} opts.senderSigningPrivKeyEnc — at-rest encrypted Ed25519 signing private key of the sender
     * @returns {{
     *   ephemeralPubKey: string,
     *   wrappedKeySender:    { iv: string, tag: string, ct: string },
     *   wrappedKeyRecipient: { iv: string, tag: string, ct: string },
     *   messageEnc:          { iv: string, tag: string, ct: string },
     *   sig: string
     * }} all values are base64-encoded
     * @throws {TypeError} if message is not a non-empty string
     * @throws {Error}     if message exceeds MAX_PLAINTEXT_LEN characters
     */
    encryptMessage({ message, senderKpId, recipientKpId, senderPubKeyB64, recipientPubKeyB64, senderSigningPrivKeyEnc }) {
        if (typeof message !== 'string' || message.length === 0) {
            throw new TypeError('message must be a non-empty string');
        }
        if (message.length > constantProvisioning.MAX_PLAINTEXT_LEN) {
            throw new Error(`message exceeds the maximum length of ${constantProvisioning.MAX_PLAINTEXT_LEN} characters`);
        }
        if (!constantProvisioning.UUID_RE.test(senderKpId)) {
            throw new TypeError('senderKpId must be a valid UUID');
        }
        if (!constantProvisioning.UUID_RE.test(recipientKpId)) {
            throw new TypeError('recipientKpId must be a valid UUID');
        }

        const senderPubDer    = Buffer.from(senderPubKeyB64, 'base64');
        const recipientPubDer = Buffer.from(recipientPubKeyB64, 'base64');

        // Parse public keys early to fail fast on malformed input.
        const senderPubKey    = crypto.createPublicKey({ key: senderPubDer,    format: 'der', type: 'spki' });
        const recipientPubKey = crypto.createPublicKey({ key: recipientPubDer, format: 'der', type: 'spki' });

        if (senderPubKey.asymmetricKeyType !== 'x25519') {
            throw new Error('sender public key must be x25519');
        }
        if (recipientPubKey.asymmetricKeyType !== 'x25519') {
            throw new Error('recipient public key must be x25519');
        }

        // Generate a fresh ephemeral keypair. The private key is used only
        // within this function and is never stored or returned.
        const { privateKey: ephPriv, publicKey: ephPub } = crypto.generateKeyPairSync('x25519');

        // Export once — used in AAD and in the payload.
        const ephPubDer = ephPub.export({ type: 'spki', format: 'der' });

        // Build the canonical AAD envelope binding v, s, r, e for all GCM operations.
        const aad = this._buildEnvelopeAAD(senderKpId, recipientKpId, ephPubDer, 5);

        // Compute two independent ECDH shared secrets — one for each party —
        // using the same ephemeral private key and each party's permanent public key.
        const sharedSender    = crypto.diffieHellman({ privateKey: ephPriv, publicKey: senderPubKey });
        const sharedRecipient = crypto.diffieHellman({ privateKey: ephPriv, publicKey: recipientPubKey });

        // Use the ephemeral public key as HKDF salt for stronger domain separation.
        const hkdfSalt = crypto.createHash('sha256').update(ephPubDer).digest();

        // Derive separate wrap keys from each secret using domain-separated HKDF labels.
        const wrapKeySender = Buffer.from(
            crypto.hkdfSync('sha256', sharedSender,    hkdfSalt, Buffer.from('sinca:v5:wrap:sender'), 32),
        );
        const wrapKeyRecipient = Buffer.from(
            crypto.hkdfSync('sha256', sharedRecipient, hkdfSalt, Buffer.from('sinca:v5:wrap:recipient'), 32),
        );

        // sessionKey — a completely random 32-byte symmetric key generated
        // fresh for every message. This is the key that actually encrypts the
        // message text; it is never transmitted in plaintext.
        const sessionKey = crypto.randomBytes(32);

        let senderSigningPrivDer;
        try {
            // --- Step 1: wrap the session key for the sender ---
            const wrappedKeySender    = this._aesGcmEncrypt(wrapKeySender,    sessionKey,                    aad);

            // --- Step 2: wrap the session key for the recipient ---
            const wrappedKeyRecipient = this._aesGcmEncrypt(wrapKeyRecipient, sessionKey,                    aad);

            // --- Step 3: encrypt the message with the session key ---
            const messageEnc          = this._aesGcmEncrypt(sessionKey,       Buffer.from(message, 'utf8'), aad);

            // Build the compact payload object (matching the serialised form) for signing.
            const s  = senderKpId.replace(/-/g, '');
            const r  = recipientKpId.replace(/-/g, '');
            const e  = ephPubDer.toString('base64');
            const ks = { i: wrappedKeySender.iv,    t: wrappedKeySender.tag,    c: wrappedKeySender.ct };
            const kr = { i: wrappedKeyRecipient.iv, t: wrappedKeyRecipient.tag, c: wrappedKeyRecipient.ct };
            const m  = { i: messageEnc.iv,           t: messageEnc.tag,          c: messageEnc.ct };

            // Sign the full payload (excluding sig) after all ciphertexts are produced
            // so the signature covers the ciphertext integrity.
            senderSigningPrivDer = this._decryptPrivateKey(senderSigningPrivKeyEnc);
            const senderSigningPrivKey = crypto.createPrivateKey({ key: senderSigningPrivDer, format: 'der', type: 'pkcs8' });
            if (senderSigningPrivKey.asymmetricKeyType !== 'ed25519') {
                throw new Error('sender signing private key must be ed25519');
            }
            const payloadForSig = this._buildSigningPayload(s, r, e, ks, kr, m);
            const sig = crypto.sign(null, payloadForSig, senderSigningPrivKey);

            return {
                ephemeralPubKey: e,
                wrappedKeySender,
                wrappedKeyRecipient,
                messageEnc,
                sig: sig.toString('base64'),
            };
        } finally {
            sessionKey.fill(0);
            wrapKeySender.fill(0);
            wrapKeyRecipient.fill(0);
            sharedSender.fill(0);
            sharedRecipient.fill(0);
            if (senderSigningPrivDer) senderSigningPrivDer.fill(0);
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
     * @param {{ eph: string, keySender: object, keyRecipient: object, msg: object, sig: string }} parsed
     *   — structured payload from `deserializePayload`
     * @param {string}  ownPrivKeyEnc          — at-rest encrypted X25519 private key of the decrypting party
     * @param {boolean} isSender               — true to use the sender-wrapped key, false for recipient
     * @param {string}  senderSigningPubKeyB64  — base64 DER SPKI Ed25519 signing public key of the sender
     * @returns {string} plaintext UTF-8 string
     * @throws {Error} if signature verification fails or any GCM auth tag fails
     */
    decryptMessage(parsed, ownPrivKeyEnc, isSender, senderSigningPubKeyB64) {
        let privDer, shared, keyWrapKey, sessionKey;
        try {
            privDer = this._decryptPrivateKey(ownPrivKeyEnc);

            // Parse keys early to fail fast on malformed input.
            const ownPrivKey = crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' });
            if (ownPrivKey.asymmetricKeyType !== 'x25519') {
                throw new Error('own private key must be x25519');
            }

            const ephPubDer  = b64('parsed.eph', parsed.eph);
            const ephPubKey  = crypto.createPublicKey({ key: ephPubDer, format: 'der', type: 'spki' });
            if (ephPubKey.asymmetricKeyType !== 'x25519') {
                throw new Error('ephemeral public key must be x25519');
            }

            // Verify the sender's Ed25519 signature over the full payload before proceeding.
            const senderSigningPubDer = b64('senderSigningPubKeyB64', senderSigningPubKeyB64);
            const senderSigningPubKey = crypto.createPublicKey({ key: senderSigningPubDer, format: 'der', type: 'spki' });
            if (senderSigningPubKey.asymmetricKeyType !== 'ed25519') {
                throw new Error('sender signing public key must be ed25519');
            }
            const payloadForSig = this._buildSigningPayload(
                parsed.s.replace(/-/g, ''),
                parsed.r.replace(/-/g, ''),
                parsed.eph,
                { i: parsed.keySender.iv,    t: parsed.keySender.tag,    c: parsed.keySender.ct },
                { i: parsed.keyRecipient.iv, t: parsed.keyRecipient.tag, c: parsed.keyRecipient.ct },
                { i: parsed.msg.iv,          t: parsed.msg.tag,          c: parsed.msg.ct },
            );
            const sigBuf   = b64('sig', parsed.sig);
            const sigValid = crypto.verify(null, payloadForSig, senderSigningPubKey, sigBuf);
            if (!sigValid) throw new Error('Sender signature verification failed');

            // Re-derive the ECDH shared secret using our permanent private key and
            // the ephemeral public key that was stored in the payload.
            shared = crypto.diffieHellman({ privateKey: ownPrivKey, publicKey: ephPubKey });

            // Use the same HKDF salt and domain-separated label as during encryption.
            const hkdfSalt = crypto.createHash('sha256').update(ephPubDer).digest();
            const label    = isSender ? 'sinca:v5:wrap:sender' : 'sinca:v5:wrap:recipient';
            keyWrapKey = Buffer.from(
                crypto.hkdfSync('sha256', shared, hkdfSalt, Buffer.from(label), 32),
            );

            // Rebuild the canonical AAD envelope from the stored payload fields.
            const aad = this._buildEnvelopeAAD(parsed.s, parsed.r, ephPubDer, 5);

            // Select the appropriate wrapped key based on the decryptor's role.
            const wrappedKey = isSender ? parsed.keySender : parsed.keyRecipient;

            // Decode the wrapped key and message fields. Full validation (length, canonical
            // base64) was already performed by deserializePayload; direct Buffer.from() suffices.
            const wrapIv  = Buffer.from(wrappedKey.iv,  'base64');
            const wrapTag = Buffer.from(wrappedKey.tag, 'base64');
            const wrapCt  = Buffer.from(wrappedKey.ct,  'base64');

            const msgIv  = Buffer.from(parsed.msg.iv,  'base64');
            const msgTag = Buffer.from(parsed.msg.tag, 'base64');
            const msgCt  = Buffer.from(parsed.msg.ct,  'base64');

            // --- Step 1: unwrap (decrypt) the session key ---
            // sessionKey — the recovered random symmetric key for this message
            sessionKey = this._aesGcmDecrypt(keyWrapKey, wrapIv, wrapTag, wrapCt, aad);
            if (sessionKey.length !== 32) throw new Error('Unwrapped session key must be 32 bytes');

            // --- Step 2: decrypt the message with the recovered session key ---
            return this._aesGcmDecrypt(sessionKey, msgIv, msgTag, msgCt, aad).toString('utf8');
        } catch (err) {
            logger.warn({ err }, 'decryptMessage failed');
            throw new Error('Decrypt failed');
        } finally {
            if (privDer)    privDer.fill(0);
            if (shared)     shared.fill(0);
            if (keyWrapKey) keyWrapKey.fill(0);
            if (sessionKey) sessionKey.fill(0);
        }
    }

    /**
     * Serialize a payload to an opaque base64 string.
     *
     * The inner JSON structure (v5):
     * ```json
     * { "v":5, "s":"<senderKpId>", "r":"<recipientKpId>",
     *   "e":"<ephPubKeyB64>",
     *   "ks":{"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "kr":{"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "m": {"i":"<IV>","t":"<tag>","c":"<ct>"},
     *   "sig":"<Ed25519 signature over full payload (v,s,r,e,ks,kr,m)>"  }
     * ```
     * `e` = ephemeral public key, `ks` = session key wrapped for sender,
     * `kr` = session key wrapped for recipient, `m` = message ciphertext,
     * `sig` = Ed25519 sender signature over the full payload (v, s, r, e, ks, kr, m).
     * UUIDs stored without hyphens. The whole JSON is base64-encoded.
     *
     * @param {string} senderKpId    — UUID of the sender's keypair
     * @param {string} recipientKpId — UUID of the recipient's keypair
     * @param {{ ephemeralPubKey: string, wrappedKeySender: object, wrappedKeyRecipient: object, messageEnc: object, sig: string }} enc — from `encryptMessage`
     * @returns {string} opaque base64 string
     */
    serializePayload(senderKpId, recipientKpId, enc) {
        const json = JSON.stringify({
            v: 5,
            s: senderKpId.replace(/-/g, ''),
            r: recipientKpId.replace(/-/g, ''),
            e: enc.ephemeralPubKey,
            // ks = session key wrapped for sender
            ks: { i: enc.wrappedKeySender.iv,    t: enc.wrappedKeySender.tag,    c: enc.wrappedKeySender.ct },
            // kr = session key wrapped for recipient
            kr: { i: enc.wrappedKeyRecipient.iv, t: enc.wrappedKeyRecipient.tag, c: enc.wrappedKeyRecipient.ct },
            // m = encrypted message components
            m:  { i: enc.messageEnc.iv, t: enc.messageEnc.tag, c: enc.messageEnc.ct },
            // sig = Ed25519 sender signature over the full payload (v, s, r, e, ks, kr, m)
            sig: enc.sig,
        });
        const result = Buffer.from(json).toString('base64');
        if (result.length > MAX_PAYLOAD_B64_LEN) {
            throw new Error(`Serialized payload exceeds maximum size of ${MAX_PAYLOAD_B64_LEN} characters`);
        }
        return result;
    }

    /**
     * Deserialize an opaque payload string produced by `serializePayload`.
     *
     * @param {string} str — base64-encoded payload from `serializePayload`
     * @returns {{
     *   s: string, r: string, eph: string,
     *   keySender:    { iv: string, tag: string, ct: string },
     *   keyRecipient: { iv: string, tag: string, ct: string },
     *   msg:          { iv: string, tag: string, ct: string },
     *   sig: string
     * }} `s` and `r` are full UUID strings (hyphens restored)
     * @throws {Error} on invalid base64, unsupported version, or missing fields
     */
    deserializePayload(str) {
        // Guard against pathologically large inputs before decoding.
        if (typeof str !== 'string' || str.length > MAX_PAYLOAD_B64_LEN) {
            throw new Error('Payload too large or not a string');
        }
        // base64-decode back to JSON, then parse.
        // The strict b64() helper rejects non-canonical base64 (invalid chars, wrong padding).
        // The reviver guards against prototype pollution via __proto__ or constructor keys.
        let obj;
        try {
            const jsonBuf = b64('payload', str);
            obj = JSON.parse(jsonBuf.toString('utf8'), (key, value) => {
                if (key === '__proto__' || key === 'constructor') throw new Error('Malformed payload');
                return value;
            });
        } catch {
            throw new Error('Malformed payload');
        }
        if (obj.v !== 5) throw new Error('Unsupported payload version');
        if (typeof obj.s !== 'string' || typeof obj.r !== 'string' || typeof obj.e !== 'string') {
            throw new TypeError('Malformed payload');
        }
        if (!/^[0-9a-f]{32}$/i.test(obj.s) || !/^[0-9a-f]{32}$/i.test(obj.r)) throw new Error('Malformed payload');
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

        // Validate binary field lengths to catch malformed payloads early.
        requireLen('ks.iv',  b64('ks.iv',  obj.ks.i), 12);
        requireLen('ks.tag', b64('ks.tag', obj.ks.t), 16);
        b64('ks.ct', obj.ks.c);

        requireLen('kr.iv',  b64('kr.iv',  obj.kr.i), 12);
        requireLen('kr.tag', b64('kr.tag', obj.kr.t), 16);
        b64('kr.ct', obj.kr.c);

        requireLen('msg.iv',  b64('msg.iv',  obj.m.i), 12);
        requireLen('msg.tag', b64('msg.tag', obj.m.t), 16);
        b64('msg.ct', obj.m.c);

        if (typeof obj.sig !== 'string' || obj.sig.length === 0) throw new TypeError('Malformed signature');
        b64('sig', obj.sig);

        // Validate that the ephemeral public key is parseable as SPKI and is x25519.
        try {
            const ephKey = crypto.createPublicKey({ key: Buffer.from(obj.e, 'base64'), format: 'der', type: 'spki' });
            if (ephKey.asymmetricKeyType !== 'x25519') throw new Error('Wrong key type');
        } catch {
            throw new Error('Malformed ephemeral public key');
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
            // sig = Ed25519 sender signature over the full payload (v, s, r, e, ks, kr, m)
            sig: obj.sig,
        };
    }
}

module.exports = new CryptoService();
