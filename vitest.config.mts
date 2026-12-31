// Unit-test config. The site build stays in vite.config.mts; this only adds a DOM and the
// test-file glob, and reuses the same aliases so a test resolves imports exactly as the app does.
import path from 'path';
import { defineConfig } from 'vitest/config';

import { simlPlugin } from './tools/vite/siml.mts';
import { UI_ALIASES } from './vite.config.mts';

const here = import.meta.dirname;

// A root `include` would make the `tailwind-node` project run every test file, not only its own two files.
const TESTS = ['ui/**/*.test.ts', 'ui/**/*.test.tsx'];
// These two files import @tailwindcss/node (through ui/testing/tailwind/), and that import calls
// module.registerHooks. They run separately in the forks pool because in the vm pools Vitest
// replaces node:module with a stub that throws on that call.
const TAILWIND_NODE_TESTS = ['ui/canonical_classes.test.ts', 'ui/no_class_hooks.test.ts'];

export default defineConfig({
	resolve: {
		alias: {
			'virtual:i18next-loader': path.resolve(here, 'tools/vite/stub-i18n.js'),
			...UI_ALIASES,
		},
	},
	plugins: [simlPlugin()],
	// Same JSX contract as the app.
	oxc: {
		jsx: { runtime: 'automatic', importSource: 'react' },
	},
	test: {
		environment: 'happy-dom',
		setupFiles: [path.resolve(here, 'vitest.setup.ts')],
		restoreMocks: true,
		// Vitest empties every CSS import it does not include, `?raw` too; SPEC_THEMES and COLOR_TOKENS parse these.
		css: { include: [/\/ui\/styles\/theme\/(specs|colors)\.css\?raw$/] },
		// An externalised dependency imports chart.js natively, past `vi.mock('chart.js')`, and the
		// real one cannot build its scales under happy-dom.
		server: { deps: { inline: ['react-chartjs-2'] } },
		// The vm workers share one process, and each keeps every file's world until it reaches `vmMemoryLimit`. Six of
		// them hold too much beside a dev server or another checkout's run, so only CI starts six.
		maxWorkers: process.env.CI ? 6 : 2,
		vmMemoryLimit: process.env.CI ? undefined : '300MB',
		// Most tests run in the vmThreads pool because it loads happy-dom once per worker. The forks pool
		// loads it once per test file. Each test file still gets a new window.
		projects: [
			{ extends: true, test: { name: 'vm', pool: 'vmThreads', include: TESTS, exclude: TAILWIND_NODE_TESTS } },
			{ extends: true, test: { name: 'tailwind-node', pool: 'forks', include: TAILWIND_NODE_TESTS } },
		],
	},
});
