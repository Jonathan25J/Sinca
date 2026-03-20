const path = require('node:path');
const os   = require('node:os');
const fs   = require('node:fs');

// Prevent dotenv from loading the project's .env file (which sets SECRETS_DIR=./secrets).
// This ensures SecretsProvisioning loads secrets only from the directory we control in tests.
jest.mock('dotenv', () => ({ config: jest.fn() }));

describe('SecretsProvisioning', () => {
    let tmpDir;

    beforeEach(() => {
        // Create a temp directory with fake secret files.
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinca-secrets-'));
        fs.writeFileSync(path.join(tmpDir, 'app_token'),          'test-token\n');
        fs.writeFileSync(path.join(tmpDir, 'app_client_id'),      'test-client-id\n');
        fs.writeFileSync(path.join(tmpDir, 'key_encryption_key'), 'a'.repeat(64) + '\n');
        fs.writeFileSync(path.join(tmpDir, 'postgres_password'),  'db-password\n');

        // Clear any existing env vars so SecretsProvisioning will load the files.
        delete process.env.APP_TOKEN;
        delete process.env.APP_CLIENT_ID;
        delete process.env.KEY_ENCRYPTION_KEY;
        delete process.env.POSTGRES_PASSWORD;

        process.env.SECRETS_DIR = tmpDir;

        // Reset Jest's module registry so the module constructor re-runs on next require.
        jest.resetModules();
    });

    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        delete process.env.SECRETS_DIR;
        delete process.env.APP_TOKEN;
        delete process.env.APP_CLIENT_ID;
        delete process.env.KEY_ENCRYPTION_KEY;
        delete process.env.POSTGRES_PASSWORD;
        jest.resetModules();
    });

    it('loads secrets from the secrets directory', () => {
        require('../../../utils/provisioning/SecretsProvisioning');
        expect(process.env.APP_TOKEN).toBe('test-token');
        expect(process.env.APP_CLIENT_ID).toBe('test-client-id');
        expect(process.env.POSTGRES_PASSWORD).toBe('db-password');
    });

    it('does not overwrite already-set environment variables', () => {
        process.env.APP_TOKEN = 'already-set';
        require('../../../utils/provisioning/SecretsProvisioning');
        expect(process.env.APP_TOKEN).toBe('already-set');
    });

    it('silently ignores missing secret files', () => {
        fs.unlinkSync(path.join(tmpDir, 'app_token'));
        expect(() => require('../../../utils/provisioning/SecretsProvisioning')).not.toThrow();
        expect(process.env.APP_TOKEN).toBeUndefined();
    });

    it('uses /run/secrets as the default when SECRETS_DIR is not set', () => {
        // Remove SECRETS_DIR so the ?? fallback branch is taken.
        delete process.env.SECRETS_DIR;
        // /run/secrets does not exist in the test environment; all reads silently fail.
        expect(() => require('../../../utils/provisioning/SecretsProvisioning')).not.toThrow();
        // All env vars remain unset because the files could not be read.
        expect(process.env.APP_TOKEN).toBeUndefined();
        expect(process.env.APP_CLIENT_ID).toBeUndefined();
    });
});
