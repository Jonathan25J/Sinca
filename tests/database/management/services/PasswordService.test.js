const passwordService = require('../../../../database/management/services/passwordService');

describe('PasswordService', () => {
    describe('hashPassword', () => {
        it('returns a string in "salt:hash" format', () => {
            const result = passwordService.hashPassword('mypassword');
            expect(typeof result).toBe('string');
            const parts = result.split(':');
            expect(parts.length).toBe(2);
            expect(parts[0].length).toBeGreaterThan(0);
            expect(parts[1].length).toBeGreaterThan(0);
        });

        it('produces different hashes for the same password (random salt)', () => {
            const h1 = passwordService.hashPassword('same');
            const h2 = passwordService.hashPassword('same');
            expect(h1).not.toBe(h2);
        });
    });

    describe('verifyPassword', () => {
        it('returns true when password matches the stored hash', () => {
            const stored = passwordService.hashPassword('correct');
            expect(passwordService.verifyPassword('correct', stored)).toBe(true);
        });

        it('returns false when password does not match', () => {
            const stored = passwordService.hashPassword('correct');
            expect(passwordService.verifyPassword('wrong', stored)).toBe(false);
        });

        it('returns false on a malformed stored string', () => {
            expect(passwordService.verifyPassword('password', 'notvalid')).toBe(false);
        });

        it('returns false on an empty stored string', () => {
            expect(passwordService.verifyPassword('password', '')).toBe(false);
        });

        it('is timing-safe (does not throw on malformed hash hex)', () => {
            expect(() => passwordService.verifyPassword('x', 'salt:ZZZNOTVALIDHEX')).not.toThrow();
        });
    });
});
