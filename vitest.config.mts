// Unit-test config. The site build stays in vite.config.mts; this only adds a DOM and the
// test-file glob, and reuses the same aliases so a test resolves imports exactly as the app does.
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';

import { UI_ALIASES } from './vite.config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
	resolve: {
		alias: {
			'virtual:i18next-loader': path.resolve(here, 'tools/vite/stub-i18n.js'),
			...UI_ALIASES,
		},
	},
	// Same JSX contract as the app.
	oxc: {
		jsx: { runtime: 'automatic', importSource: 'react' },
	},
	test: {
		environment: 'happy-dom',
		setupFiles: [path.resolve(here, 'vitest.setup.ts')],
		include: ['ui/**/*.test.ts', 'ui/**/*.test.tsx'],
		restoreMocks: true,
		// Vitest 5 turns clearMocks on by default, but addon.ts calls fetch once, on import, and
		// addon.test.ts checks that call. Clearing would wipe it after the import and before the
		// check, so clearMocks is disabled.
		clearMocks: false,
		// An externalised dependency imports chart.js natively, past `vi.mock('chart.js')`, and the
		// real one cannot build its scales under happy-dom.
		server: { deps: { inline: ['react-chartjs-2'] } },
	},
});
