const SHOWN_STEP_MS = 1_000;
const FINISH_SMOOTHING_MS = 10_000;
const RISE_AFTER_MS = 5_000;
const RISE_RATIO = 1.1;

type Shown = {
	smoothedFinish: number;
	lastFinish: number;
	lastAt: number;
	shownMs: number;
	shownAt: number;
	higherSince: number | undefined;
};

type SmootherState = { kind: 'warming'; since: number } | ({ kind: 'shown' } & Shown);

export class TimeLeftSmoother {
	private state: SmootherState | undefined;

	next(estimateMs: number | undefined, nowMs: number): number | undefined {
		if (estimateMs === undefined) {
			this.state = undefined;
			return undefined;
		}
		const state = this.state;
		if (!state) {
			this.state = { kind: 'warming', since: nowMs };
			return undefined;
		}
		const finish = nowMs + estimateMs;
		if (state.kind === 'warming') {
			if (nowMs - state.since < SHOWN_STEP_MS) return undefined;
			this.state = {
				kind: 'shown',
				smoothedFinish: finish,
				lastFinish: finish,
				lastAt: nowMs,
				shownMs: estimateMs,
				shownAt: nowMs,
				higherSince: undefined,
			};
			return estimateMs;
		}
		return this.step(state, finish, nowMs);
	}

	private step(state: Shown, finish: number, nowMs: number): number {
		const weight = 1 - Math.exp(-(nowMs - state.lastAt) / FINISH_SMOOTHING_MS);
		state.smoothedFinish += (state.lastFinish - state.smoothedFinish) * weight;
		state.lastFinish = finish;
		state.lastAt = nowMs;
		if (nowMs - state.shownAt < SHOWN_STEP_MS) return state.shownMs;
		state.shownAt = nowMs;
		const smoothedMs = Math.max(0, state.smoothedFinish - nowMs);
		if (smoothedMs <= state.shownMs) {
			state.shownMs = smoothedMs;
			state.higherSince = undefined;
		} else if (smoothedMs > state.shownMs * RISE_RATIO) {
			state.higherSince ??= nowMs;
			if (nowMs - state.higherSince >= RISE_AFTER_MS) {
				state.shownMs = smoothedMs;
				state.higherSince = undefined;
			}
		} else {
			state.higherSince = undefined;
		}
		return state.shownMs;
	}
}
