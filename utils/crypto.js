const crypto = require('node:crypto');
require('dotenv').config();

let _encKey = null;

function getEncKey() {
    if (_encKey) return _encKey;
    const hex = process.env.KEY_ENCRYPTION_KEY;
    if (!hex || hex.length !== 64) {
        throw new Error('KEY_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)');
    }
    _encKey = Buffer.from(hex, 'hex');
    return _encKey;
}

/**
 * Generate a new P-256 EC keypair.
 * @returns {{ publicKey: string, privateKeyEnc: string }}
 *   publicKey    – base64-encoded DER SPKI public key (safe to store/share)
 *   privateKeyEnc – AES-256-GCM encrypted private key, base64-encoded
 */
function generateKeypair() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
        namedCurve: 'P-256',
        publicKeyEncoding:  { type: 'spki',  format: 'der' },
        privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    });
    return {
        publicKey:     publicKey.toString('base64'),
        privateKeyEnc: _encryptPrivateKey(privateKey),
    };
}

function _encryptPrivateKey(privKeyDer) {
    const iv      = crypto.randomBytes(12);
    const cipher  = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
    const ct      = Buffer.concat([cipher.update(privKeyDer), cipher.final()]);
    const tag     = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ct]).toString('base64');
}

function _decryptPrivateKey(enc) {
    const buf       = Buffer.from(enc, 'base64');
    const iv        = buf.subarray(0, 12);
    const tag       = buf.subarray(12, 28);
    const ct        = buf.subarray(28);
    const decipher  = crypto.createDecipheriv('aes-256-gcm', getEncKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/**
 * Encrypt a plaintext message using ECDH key agreement + AES-256-GCM.
 *
 * Both the sender (private_sender + public_recipient) and the recipient
 * (private_recipient + public_sender) derive the identical shared secret via
 * ECDH, so either party can decrypt.
 *
 * @param {string} message         – plaintext
 * @param {string} senderPrivKeyEnc – encrypted private key of the sender (DB value)
 * @param {string} recipientPubKeyB64 – base64 DER SPKI public key of the recipient
 * @returns {{ ct: string, iv: string, tag: string }} all values are base64
 */
function encryptMessage(message, senderPrivKeyEnc, recipientPubKeyB64) {
    const privDer = _decryptPrivateKey(senderPrivKeyEnc);
    const pubDer  = Buffer.from(recipientPubKeyB64, 'base64');

    const shared = crypto.diffieHellman({
        privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
        publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
    });

    const aesKey = Buffer.from(
        crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v1'), 32)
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
 * Decrypt a message payload.
 *
 * @param {{ ct: string, iv: string, tag: string }} payload – all base64
 * @param {string} recipientPrivKeyEnc – encrypted private key of the decrypting party
 * @param {string} senderPubKeyB64     – base64 DER SPKI public key of the other party
 * @returns {string} plaintext
 * @throws if the auth tag does not verify (wrong key or tampered ciphertext)
 */
function decryptMessage(payload, recipientPrivKeyEnc, senderPubKeyB64) {
    const privDer = _decryptPrivateKey(recipientPrivKeyEnc);
    const pubDer  = Buffer.from(senderPubKeyB64, 'base64');

    const shared = crypto.diffieHellman({
        privateKey: crypto.createPrivateKey({ key: privDer, format: 'der', type: 'pkcs8' }),
        publicKey:  crypto.createPublicKey({  key: pubDer,  format: 'der', type: 'spki'  }),
    });

    const aesKey   = Buffer.from(
        crypto.hkdfSync('sha256', shared, Buffer.alloc(0), Buffer.from('sinca-v1'), 32)
    );
    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, Buffer.from(payload.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));

    return Buffer.concat([
        decipher.update(Buffer.from(payload.ct, 'base64')),
        decipher.final(),
    ]).toString('utf8');
}

/**
 * Serialize an encrypted payload to a compact JSON string for Discord.
 * UUIDs are stored without hyphens to save space.
 */
function serializePayload(senderKpId, recipientKpId, enc) {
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
 * Deserialize an encrypted payload string.
 * @throws on invalid format or unsupported version
 */
function deserializePayload(str) {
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

module.exports = { generateKeypair, encryptMessage, decryptMessage, serializePayload, deserializePayload };
