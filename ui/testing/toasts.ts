/**
 * Records the toasts a test's code raises, in place of the real `toastManager`.
 *
 * `vi.hoisted` cannot reach an import, so a test reaches this module twice: statically, to read
 * `toasts`, and inside the `vi.mock` factory, which the hoisting runs before the imports. Both
 * resolve the same module instance. `vi.resetModules()` evaluates this module again, so a test file
 * that resets modules keeps a `vi.hoisted` recorder of its own.
 */
export const toasts: Array<{ variant: string; body: unknown }> = [];

export const mockToast = async (importOriginal: () => Promise<unknown>) => ({
	...((await importOriginal()) as typeof import('@ui-kit/Toast')),
	toastManager: {
		add: (options: { variant: string; body: unknown }) => {
			toasts.push(options);
			return '';
		},
		close: () => {},
	},
});
