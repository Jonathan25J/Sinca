import { configs } from '@eslint/js';

module.exports = [
	configs.recommended,
	{
		languageOptions: {
			ecmaVersion: 'latest',
		},
		rules: {},
	},
];