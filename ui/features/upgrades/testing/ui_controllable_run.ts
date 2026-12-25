import type { RunDeps, RunFn } from '../model/run';
import type { RunOutcome } from '../model/run_state';

export const controllableRun = () => {
	const calls: Array<{ deps: RunDeps; settle: (result: RunOutcome) => void; fail: (error: unknown) => void }> = [];
	const runFn: RunFn = (_host, _settings, deps) =>
		new Promise((resolve, reject) => {
			calls.push({ deps, settle: resolve, fail: reject });
		});
	const call = (index: number) => {
		const found = calls[index];
		if (!found) throw new Error(`run ${index} never started`);
		return found;
	};
	return { runFn, call };
};
