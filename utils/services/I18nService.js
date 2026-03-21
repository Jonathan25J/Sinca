const path = require('node:path');
const fs   = require('node:fs');

/**
 * I18nService provides internationalization support by loading locale-specific
 * JSON message files and resolving dot-separated message keys with optional
 * placeholder replacement. Placeholders use `{{name}}` syntax.
 */
class I18nService {

    constructor() {
        this._locale   = 'en';
        this._messages = {};
        this._loadLocale(this._locale);
    }

    /**
     * Returns the currently active locale code.
     *
     * @returns {string}
     */
    get locale() {
        return this._locale;
    }

    /**
     * Switch to a different locale. Loads the corresponding JSON file from
     * the `locales/` directory.
     *
     * @param {string} locale - BCP-47 language tag (e.g. 'en', 'nl').
     */
    setLocale(locale) {
        this._locale = locale;
        this._loadLocale(locale);
    }

    /**
     * Resolve a message by its dot-separated key and replace `{{placeholder}}`
     * tokens with the supplied values.
     *
     * @param {string} key - Dot-separated path into the messages object (e.g. 'keypair.create.title').
     * @param {Record<string, string>} [replacements={}] - Key-value pairs for placeholder substitution.
     * @returns {string} The resolved message string, or the raw key when not found.
     */
    t(key, replacements = {}) {
        let value = this._messages;
        for (const segment of key.split('.')) {
            value = value?.[segment];
        }
        if (typeof value !== 'string') return key;
        return value.replace(/\{\{(\w+)\}\}/g, (_, name) => replacements[name] ?? '');
    }

    /** @private */
    _loadLocale(locale) {
        const filePath = path.join(__dirname, '..', '..', 'locales', `${locale}.json`);
        this._messages = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
}

const i18nService = new I18nService();
module.exports = i18nService;
