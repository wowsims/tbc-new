import type { TalentsConfig } from '@sim/talents/config';
import { newTalentsConfig } from '@sim/talents/config';
import { parseTalentsString, serializeTalentsString } from '@sim/talents/talents_string';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildTalentGraph } from '../../model/tree_graph';
import { TalentTreePicker } from './TalentTreePicker';

// The icon comes from the database, which no unit test has.
const { lookedUpSpells } = vi.hoisted(() => ({ lookedUpSpells: [] as Array<number | undefined> }));

vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: (actionId: { spellId?: number }) => {
		lookedUpSpells.push(actionId.spellId);
		return { iconUrl: `icon-${actionId.spellId}`, name: '', href: '', ready: true };
	},
}));

type Fake = Record<string, never>;

const COLS = 4;

const mkTalent = (index: number, overrides: Record<string, unknown> = {}) => ({
	fieldName: `talent${index}`,
	fancyName: `Talent ${index}`,
	location: { rowIdx: Math.floor(index / COLS), colIdx: index % COLS },
	spellIds: [1, 2, 3, 4, 5].map(rank => 100 * index + rank),
	maxPoints: 5,
	...overrides,
});

const plainTree = (name: string) => ({
	name,
	backgroundUrl: `${name}.jpg`,
	talents: Array.from({ length: 5 * COLS }, (_, index) => mkTalent(index)),
});

const config: TalentsConfig<Fake> = newTalentsConfig<Fake>([
	{
		name: 'First',
		backgroundUrl: 'first.jpg',
		talents: [
			mkTalent(0),
			mkTalent(1, { maxPoints: 1, spellIds: [999] }),
			mkTalent(2),
			mkTalent(3),
			mkTalent(4),
			mkTalent(5, { prereqLocation: { rowIdx: 0, colIdx: 1 } }),
			mkTalent(6),
			mkTalent(7),
			mkTalent(8),
			mkTalent(9),
			mkTalent(10),
			mkTalent(11),
		],
	},
	plainTree('Second'),
	plainTree('Third'),
]);

const graph = buildTalentGraph(config);

const tree = (talentsString: string) => {
	const onChange = vi.fn();
	render(<TalentTreePicker config={config} graph={graph} points={parseTalentsString(config, talentsString)} treeIdx={0} onChange={onChange} />);
	return { onChange, written: () => serializeTalentsString(onChange.mock.calls.at(-1)![0]) };
};

const talents = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-testid="talent-picker-root"]'));
const arrows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="talent-req-arrow"]'));

afterEach(() => vi.useRealTimers());

describe('TalentTreePicker layout', () => {
	it('reports the points spent in this tree', () => {
		tree('55');
		expect(screen.getByTestId('talent-tree-points').textContent).toBe('6');
	});
});

describe('TalentTreePicker icons', () => {
	it('links the spell of the rank the points reach, and previews rank 1 while unspent', () => {
		tree('3');
		expect(talents()[0].getAttribute('href')).toMatch(/spell=3$/);
		document.body.innerHTML = '';

		tree('');
		expect(talents()[0].getAttribute('href')).toMatch(/spell=1$/);
	});

	it('looks the icon up by the first rank whatever the points, so spending one never blanks the cell', () => {
		lookedUpSpells.length = 0;
		tree('35');

		expect(lookedUpSpells).toEqual(config[0].talents.map(talent => talent.spellIds[0]));
	});
});

describe('TalentTreePicker tier gating', () => {
	it('leaves the string untouched when a gated click is rejected', () => {
		const { onChange, written } = tree('4');
		fireEvent.mouseDown(talents()[4], { button: 0 });
		expect(onChange).toHaveBeenCalled();
		expect(written()).toBe('4');
	});
});

describe('TalentTreePicker broken talents', () => {
	it('marks a talent whose tier lost a point as broken, and leaves the arrow above it dark', () => {
		tree('310005');
		expect(talents()[5].dataset.broken).toBe('true');
		expect(talents()[1].dataset.broken).toBe('false');
		expect(arrows()[0].dataset.reqActive).toBeUndefined();
	});
});

describe('TalentTreePicker arrows', () => {
	it('lights the arrow only when the child can take a point or holds points', () => {
		tree('50');
		expect(arrows()[0].dataset.reqActive).toBeUndefined();
		document.body.innerHTML = '';

		tree('51');
		expect(arrows()[0].dataset.reqActive).toBe('true');
	});
});

describe('TalentTreePicker mouse', () => {
	it('spends a point on left mousedown', () => {
		const { written } = tree('');
		fireEvent.mouseDown(talents()[0], { button: 0 });
		expect(written()).toBe('1');
	});

	it('unspends a point on right mousedown', () => {
		const { written } = tree('3');
		fireEvent.mouseDown(talents()[0], { button: 2 });
		expect(written()).toBe('2');
	});

	it('stops at the talent maximum rather than wrapping', () => {
		const { written } = tree('5');
		fireEvent.mouseDown(talents()[0], { button: 0 });
		expect(written()).toBe('5');
	});

	it('suppresses the context menu so a right click can unspend', () => {
		tree('');
		const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
		talents()[0].dispatchEvent(menu);
		expect(menu.defaultPrevented).toBe(true);
	});
});

// The listeners read only the coordinates.
const touch = (clientX: number, clientY: number) => ({ clientX, clientY });

describe('TalentTreePicker touch', () => {
	it('leaves touchstart uncancelled so a swipe scrolls, and cancels the release so no mousedown follows the tap', () => {
		const { written } = tree('');
		const start = createEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent(talents()[0], start);
		const end = createEvent.touchEnd(talents()[0]);
		fireEvent(talents()[0], end);
		expect(start.defaultPrevented).toBe(false);
		expect(end.defaultPrevented).toBe(true);
		expect(written()).toBe('1');
	});

	it('spends a point on a short tap', () => {
		const { written } = tree('');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchEnd(talents()[0]);
		expect(written()).toBe('1');
	});

	it('wraps a tap on a full talent back to nothing, where a click would have stuck', () => {
		const { written } = tree('5');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchEnd(talents()[0]);
		expect(written()).toBe('');
	});

	it('clears a broken talent on a tap, since it cannot take another point', () => {
		const { written } = tree('310001');
		fireEvent.touchStart(talents()[5], { touches: [touch(0, 0)] });
		fireEvent.touchEnd(talents()[5]);
		expect(written()).toBe('31');
	});

	it('clears the talent on a long press, and the release that follows changes nothing', () => {
		vi.useFakeTimers();
		const { onChange, written } = tree('3');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		vi.advanceTimersByTime(750);
		expect(written()).toBe('');

		onChange.mockClear();
		fireEvent.touchEnd(talents()[0]);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('still taps when the finger wobbles within the slop', () => {
		const { written } = tree('');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchMove(talents()[0], { touches: [touch(4, 6)] });
		fireEvent.touchEnd(talents()[0]);
		expect(written()).toBe('1');
	});

	it('does nothing once the finger moves past the slop, neither the long press nor the release', () => {
		vi.useFakeTimers();
		const { onChange } = tree('3');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchMove(talents()[0], { touches: [touch(0, 30)] });
		vi.advanceTimersByTime(750);
		fireEvent.touchEnd(talents()[0]);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('does nothing after a touchcancel', () => {
		vi.useFakeTimers();
		const { onChange } = tree('3');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchCancel(talents()[0]);
		vi.advanceTimersByTime(750);
		fireEvent.touchEnd(talents()[0]);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('ignores the touch once a second finger lands anywhere', () => {
		vi.useFakeTimers();
		const { onChange } = tree('3');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchStart(talents()[1], { touches: [touch(0, 0), touch(50, 50)] });
		vi.advanceTimersByTime(750);
		fireEvent.touchEnd(talents()[0]);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('ignores a two-finger touch, which is a pinch', () => {
		vi.useFakeTimers();
		const { onChange } = tree('3');
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0)] });
		fireEvent.touchStart(talents()[0], { touches: [touch(0, 0), touch(50, 50)] });
		vi.advanceTimersByTime(750);
		fireEvent.touchEnd(talents()[0]);
		expect(onChange).not.toHaveBeenCalled();
	});
});

describe('TalentTreePicker reset', () => {
	it('zeroes its own tree and leaves the others alone', () => {
		const onChange = vi.fn();
		render(<TalentTreePicker config={config} graph={graph} points={parseTalentsString(config, '51-5-5')} treeIdx={0} onChange={onChange} />);
		fireEvent.click(screen.getByTestId('talent-tree-reset'));
		expect(serializeTalentsString(onChange.mock.calls.at(-1)![0])).toBe('-5-5');
	});
});
