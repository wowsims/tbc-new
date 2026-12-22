import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FloatingActionBar } from './FloatingActionBar';

const observed: Array<{ callback: IntersectionObserverCallback; options?: IntersectionObserverInit }> = [];

beforeEach(() => {
	observed.length = 0;
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(
				public callback: IntersectionObserverCallback,
				public options?: IntersectionObserverInit,
			) {
				observed.push({ callback, options });
			}
			observe() {}
			disconnect() {}
			unobserve() {}
			takeRecords() {
				return [];
			}
		},
	);
});

const mount = () =>
	render(
		<FloatingActionBar
			testIdPrefix="bar"
			rootClassName=""
			sheetClassName=""
			toggleLabel="Filters"
			icon={null}
			summary="No filters"
			preview=""
			clear={{ testId: 'bar-clear', icon: null, label: 'Clear', hidden: true, onClick: () => {} }}>
			<div>The drawer's contents.</div>
		</FloatingActionBar>,
	);

const root = () => screen.getByTestId('bar-floating-action-bar-root');

describe('FloatingActionBar', () => {
	// Built inside a hidden tab, the ratio goes 0 -> pinned without ever passing through 1, so a
	// threshold of [1] alone never fires again.
	it('watches for the pin with both thresholds', () => {
		mount();

		expect(observed).toHaveLength(1);
		expect(observed[0].options).toEqual({ rootMargin: '0px 0px -1px 0px', threshold: [0, 1] });
	});

	describe('the pinned state', () => {
		const deliver = (ratios: Array<number>, clientHeight = 48) => {
			const target = root();
			Object.defineProperty(target, 'clientHeight', { value: clientHeight, configurable: true });
			const records = ratios.map(intersectionRatio => ({ target, intersectionRatio })) as unknown as Array<IntersectionObserverEntry>;
			act(() => observed[0].callback(records, null as never));
		};

		it('pins the bar once it is clipped by the viewport edge', () => {
			mount();

			deliver([0.98]);

			expect(root().hasAttribute('data-stuck')).toBe(true);
		});

		it('lets go once the bar is fully in view again', () => {
			mount();
			deliver([0.98]);

			deliver([1]);

			expect(root().hasAttribute('data-stuck')).toBe(false);
		});

		// A pane the tab switch closed has no box at all, and a ratio of 0 would otherwise read as
		// "clipped" and pin a bar nobody can see.
		it('stays unpinned while the pane it lives in is closed', () => {
			mount();
			deliver([0.98]);

			deliver([0], 0);

			expect(root().hasAttribute('data-stuck')).toBe(false);
		});

		// One delivery can carry several records, oldest first. The list growing under a bar that was
		// already pinned produces exactly this pair, and reading the first leaves it unpinned for good
		// because nothing moves again to produce another record.
		it('reads the newest record in a delivery, not the oldest', () => {
			mount();

			deliver([1, 0.98]);
			expect(root().hasAttribute('data-stuck')).toBe(true);

			deliver([0.98, 1]);
			expect(root().hasAttribute('data-stuck')).toBe(false);
		});
	});
});

// No layout runs here, so this reads the rule: below `lg` the page ends above the dock, the pinned bar stays whole in the
// viewport, and `data-stuck` never comes to give it a background over the rows.
it('has its background and border below lg without being marked stuck', () => {
	const logRunnerCss = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../LogRunner/LogRunner.css'), 'utf-8');
	const root = /\.ui-floating-action-bar-root \{([^}]*)\}/.exec(logRunnerCss)![1];
	expect(root).toContain('max-lg:bg-background');
	expect(root).toContain('max-lg:border ');
});
