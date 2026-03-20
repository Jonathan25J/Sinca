const constantProvisioning = require('../../../utils/provisioning/ConstantProvisioning');

describe('ConstantProvisioning', () => {
    describe('UUID_RE', () => {
        it('matches a valid lowercase UUID', () => {
            expect(constantProvisioning.UUID_RE.test('12345678-1234-1234-1234-123456789abc')).toBe(true);
        });

        it('matches a valid uppercase UUID', () => {
            expect(constantProvisioning.UUID_RE.test('12345678-1234-1234-1234-123456789ABC')).toBe(true);
        });

        it('does not match a UUID without hyphens', () => {
            expect(constantProvisioning.UUID_RE.test('12345678123412341234123456789abc')).toBe(false);
        });

        it('does not match a random string', () => {
            expect(constantProvisioning.UUID_RE.test('not-a-uuid')).toBe(false);
        });

        it('does not match a UUID with extra characters', () => {
            expect(constantProvisioning.UUID_RE.test('12345678-1234-1234-1234-123456789abcX')).toBe(false);
        });
    });

    describe('RESERVED_NAMES', () => {
        it('contains "default"', () => {
            expect(constantProvisioning.RESERVED_NAMES.has('default')).toBe(true);
        });

        it('contains "daily"', () => {
            expect(constantProvisioning.RESERVED_NAMES.has('daily')).toBe(true);
        });

        it('does not contain other names', () => {
            expect(constantProvisioning.RESERVED_NAMES.has('mypair')).toBe(false);
        });
    });

    describe('MAX_PLAINTEXT_LEN', () => {
        it('is a positive number', () => {
            expect(typeof constantProvisioning.MAX_PLAINTEXT_LEN).toBe('number');
            expect(constantProvisioning.MAX_PLAINTEXT_LEN).toBeGreaterThan(0);
        });

        it('equals 1200', () => {
            expect(constantProvisioning.MAX_PLAINTEXT_LEN).toBe(1200);
        });
    });
});
