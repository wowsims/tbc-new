import { type MockInstance, vi } from 'vitest';

export async function quiet<T>(body: (warn: MockInstance<typeof console.warn>) => Promise<T>): Promise<T> {
	const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	try {
		return await body(warn);
	} finally {
		warn.mockRestore();
	}
}
