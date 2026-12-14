import { describe, expect, it } from 'vitest';

import { TimeLeftSmoother } from './time_left';

type Shown = { at: number; ms: number | undefined };

const feed = (smoother: TimeLeftSmoother, estimateAt: (nowMs: number) => number | undefined, fromMs: number, toMs: number, stepMs: number) => {
	const shown: Shown[] = [];
	for (let at = fromMs; at <= toMs; at += stepMs) shown.push({ at, ms: smoother.next(estimateAt(at), at) });
	return shown;
};

const shownOnly = (shown: readonly Shown[]) => shown.filter((s): s is { at: number; ms: number } => s.ms !== undefined);

const changesOf = (shown: readonly Shown[]) => shown.filter((s, i) => i > 0 && s.ms !== shown[i - 1]!.ms);

const expectNeverUp = (shown: readonly Shown[]) => {
	const figures = shownOnly(shown);
	expect(figures.length).toBeGreaterThan(0);
	for (let i = 1; i < figures.length; i++) expect(figures[i]!.ms).toBeLessThanOrEqual(figures[i - 1]!.ms);
};

const swinging = (at: number) => (90_000 - at) * (Math.floor(at / 700) % 2 === 0 ? 1.25 : 0.8);

describe('the time left shown', () => {
	it("waits a second from a stage's first estimate, then shows the latest one", () => {
		const smoother = new TimeLeftSmoother();
		expect(smoother.next(200_000, 5_000)).toBeUndefined();
		expect(smoother.next(80_000, 5_500)).toBeUndefined();
		expect(smoother.next(60_000, 6_000)).toBe(60_000);
	});

	it('changes at most once a second, however often the estimate moves', () => {
		const smoother = new TimeLeftSmoother();
		const changes = changesOf(feed(smoother, at => (at % 200 === 0 ? 40_000 - at : 20_000 - at), 0, 30_000, 50));
		expect(changes.length).toBeGreaterThan(10);
		for (let i = 1; i < changes.length; i++) expect(changes[i]!.at - changes[i - 1]!.at).toBeGreaterThanOrEqual(1_000);
	});

	it('counts down a second each second while the estimate holds steady', () => {
		const smoother = new TimeLeftSmoother();
		const shown = feed(smoother, at => 60_000 - at, 0, 10_000, 100);
		expect(shown.filter(s => s.at % 1_000 === 0).map(s => s.ms)).toEqual([
			undefined,
			59_000,
			58_000,
			57_000,
			56_000,
			55_000,
			54_000,
			53_000,
			52_000,
			51_000,
			50_000,
		]);
	});

	it('never goes up while the estimate swings up and down around a falling trend', () => {
		expectNeverUp(feed(new TimeLeftSmoother(), swinging, 0, 85_000, 100));
	});

	it('follows the middle of a swinging estimate, not its low points', () => {
		const shown = shownOnly(feed(new TimeLeftSmoother(), swinging, 0, 60_000, 100));
		for (const s of shown.filter(s => s.at >= 20_000)) expect(Math.abs(s.ms / (90_000 - s.at) - 1)).toBeLessThan(0.1);
	});

	it('stays down after a short burst of higher estimates', () => {
		expectNeverUp(feed(new TimeLeftSmoother(), at => (at >= 10_000 && at < 13_000 ? 2 : 1) * (60_000 - at), 0, 20_000, 100));
	});

	it('goes up once the estimate has stayed clearly higher for a while', () => {
		const shown = feed(new TimeLeftSmoother(), at => (at < 10_000 ? 60_000 - at : 2 * (60_000 - at)), 0, 30_000, 100);
		const atTen = shown.find(s => s.at === 10_000)!.ms!;
		expect(shown.find(s => s.at === 12_000)!.ms!).toBeLessThanOrEqual(atTen);
		expect(shown.at(-1)!.ms!).toBeGreaterThan(atTen);
	});

	it('starts afresh after a gap with no estimate, as at a new stage', () => {
		const smoother = new TimeLeftSmoother();
		feed(smoother, at => 10_000 - at, 0, 5_000, 100);
		expect(smoother.next(undefined, 6_000)).toBeUndefined();
		expect(smoother.next(90_000, 7_000)).toBeUndefined();
		expect(smoother.next(89_000, 8_000)).toBe(89_000);
	});
});
