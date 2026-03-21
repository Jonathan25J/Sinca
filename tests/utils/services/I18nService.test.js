const path = require('node:path');
const fs   = require('node:fs');

const i18n = require('../../../utils/services/I18nService');

describe('I18nService', () => {
    describe('locale', () => {
        it('defaults to en', () => {
            expect(i18n.locale).toBe('en');
        });
    });

    describe('t', () => {
        it('resolves a top-level key', () => {
            expect(i18n.t('common.unknownSubcommand')).toBe('Unknown subcommand.');
        });

        it('resolves a nested key', () => {
            expect(i18n.t('keypair.create.title')).toBe('Keypair Created');
        });

        it('replaces a single placeholder', () => {
            const result = i18n.t('keypair.service.reservedName', { name: 'default' });
            expect(result).toBe('"default" is a reserved keypair name.');
        });

        it('replaces multiple placeholders', () => {
            const result = i18n.t('channelmapping.list.receiverViaKeymapping', { id: 'abc', name: 'alice' });
            expect(result).toBe('Receiver: abc (via keymapping alice)');
        });

        it('returns the raw key when not found', () => {
            expect(i18n.t('nonexistent.key')).toBe('nonexistent.key');
        });

        it('returns the raw key for a partially matching path', () => {
            expect(i18n.t('keypair.nonexistent')).toBe('keypair.nonexistent');
        });

        it('replaces missing placeholders with empty string', () => {
            const result = i18n.t('keypair.service.reservedName', {});
            expect(result).toBe('"" is a reserved keypair name.');
        });

        it('works with an empty replacements object', () => {
            const result = i18n.t('common.unknownSubcommand', {});
            expect(result).toBe('Unknown subcommand.');
        });
    });

    describe('setLocale', () => {
        afterAll(() => {
            i18n.setLocale('en');
        });

        it('throws when locale file does not exist', () => {
            expect(() => i18n.setLocale('xx')).toThrow();
        });

        it('updates the locale property', () => {
            i18n.setLocale('en');
            expect(i18n.locale).toBe('en');
        });
    });
});
