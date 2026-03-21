const serviceInputValidator = require('../../../utils/helpers/ServiceInputValidator');

describe('ServiceInputValidator', () => {

    // -------------------------------------------------------------------------
    // assertSnowflake
    // -------------------------------------------------------------------------
    describe('assertSnowflake', () => {
        it.each([
            '12345678901234567',   // 17 digits (minimum)
            '123456789012345678',  // 18 digits (typical)
            '1234567890123456789', // 19 digits (maximum)
        ])('accepts valid snowflake "%s"', (id) => {
            expect(() => serviceInputValidator.assertSnowflake(id)).not.toThrow();
        });

        it.each([
            ['u1',                     'short string'],
            ['abc',                    'letters'],
            ['',                       'empty string'],
            ['12345',                  'too short numeric'],
            ['12345678901234567890',   'too long numeric (20 digits)'],
            ['1234567890123456a',      'digits with letter suffix'],
        ])('throws for invalid snowflake: %s (%s)', (id) => {
            expect(() => serviceInputValidator.assertSnowflake(id)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for null', () => {
            expect(() => serviceInputValidator.assertSnowflake(null)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for undefined', () => {
            expect(() => serviceInputValidator.assertSnowflake(undefined)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for a number (wrong type)', () => {
            expect(() => serviceInputValidator.assertSnowflake(123456789012345678)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('uses the provided label in the error message', () => {
            expect(() => serviceInputValidator.assertSnowflake('u1', 'channelId')).toThrow(
                expect.objectContaining({ message: expect.stringContaining('channelId') }),
            );
        });
    });

    // -------------------------------------------------------------------------
    // assertUuid
    // -------------------------------------------------------------------------
    describe('assertUuid', () => {
        it('accepts a valid lowercase UUID', () => {
            expect(() => serviceInputValidator.assertUuid('00000000-0000-0000-0000-000000000001')).not.toThrow();
        });

        it('accepts a valid uppercase UUID', () => {
            expect(() => serviceInputValidator.assertUuid('A0B1C2D3-E4F5-6789-ABCD-EF0123456789')).not.toThrow();
        });

        it.each([
            ['kp-d',            'dash-prefixed short string'],
            ['kp1',             'short id-like string'],
            ['',                'empty string'],
            ['not-a-uuid',      'readable non-uuid'],
            ['00000000-0000-0000-0000-00000000000', 'UUID too short'],
        ])('throws for invalid UUID: %s (%s)', (id) => {
            expect(() => serviceInputValidator.assertUuid(id)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for null', () => {
            expect(() => serviceInputValidator.assertUuid(null)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for undefined', () => {
            expect(() => serviceInputValidator.assertUuid(undefined)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('uses the provided label in the error message', () => {
            expect(() => serviceInputValidator.assertUuid('kp-d', 'keypairId')).toThrow(
                expect.objectContaining({ message: expect.stringContaining('keypairId') }),
            );
        });
    });

    // -------------------------------------------------------------------------
    // assertName
    // -------------------------------------------------------------------------
    describe('assertName', () => {
        it('accepts a normal alphanumeric name', () => {
            expect(() => serviceInputValidator.assertName('my-keypair')).not.toThrow();
        });

        it('accepts a name with spaces, hyphens and underscores', () => {
            expect(() => serviceInputValidator.assertName('alice work key_2025')).not.toThrow();
        });

        it('accepts a single character name', () => {
            expect(() => serviceInputValidator.assertName('a')).not.toThrow();
        });

        it('accepts a name of exactly 100 characters', () => {
            expect(() => serviceInputValidator.assertName('a'.repeat(100))).not.toThrow();
        });

        it('throws for a name exceeding 100 characters', () => {
            expect(() => serviceInputValidator.assertName('a'.repeat(101))).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for an empty string', () => {
            expect(() => serviceInputValidator.assertName('')).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for a whitespace-only string', () => {
            expect(() => serviceInputValidator.assertName('   ')).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for null', () => {
            expect(() => serviceInputValidator.assertName(null)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('throws for undefined', () => {
            expect(() => serviceInputValidator.assertName(undefined)).toThrow(
                expect.objectContaining({ code: 'INVALID_INPUT' }),
            );
        });

        it('uses the provided label in the error message', () => {
            expect(() => serviceInputValidator.assertName('', 'keypairName')).toThrow(
                expect.objectContaining({ message: expect.stringContaining('keypairName') }),
            );
        });
    });

});
