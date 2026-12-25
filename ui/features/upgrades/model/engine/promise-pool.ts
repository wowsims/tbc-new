export type PoolTask<T> = () => Promise<T>;

export async function promisePool<T>(tasks: readonly PoolTask<T>[], n: number): Promise<T[]> {
	const results: T[] = new Array(tasks.length);
	let nextIndex = 0;
	let firstError: unknown;
	let firstErrorIndex = Number.POSITIVE_INFINITY;
	let hasError = false;

	async function worker(): Promise<void> {
		for (;;) {
			if (hasError) return;
			const index = nextIndex;
			if (index >= tasks.length) return;
			nextIndex += 1;
			const task = tasks[index]!;
			try {
				results[index] = await task();
			} catch (err) {
				if (index < firstErrorIndex) {
					firstErrorIndex = index;
					firstError = err;
				}
				hasError = true;
				return;
			}
		}
	}

	const requested = Number.isFinite(n) ? Math.trunc(n) : 1;
	const workerCount = Math.max(1, Math.min(requested, tasks.length));
	await Promise.all(Array.from({ length: workerCount }, () => worker()));

	if (hasError) throw firstError;
	return results;
}
