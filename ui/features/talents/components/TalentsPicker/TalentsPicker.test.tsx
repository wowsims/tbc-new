import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { TalentsConfig } from '@sim/talents/config';
import { newTalentsConfig } from '@sim/talents/config';
import { mageTalentsConfig } from '@sim/talents/mage';
import { FakeIntersectionObserver } from '@testing/apl/dom';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }),
}));

const { TalentsPicker } = await import('./TalentsPicker');

type Fake = Record<string, never>;

const COLS = 4;

const tree = (name: string) => ({
	name,
	backgroundUrl: `${name}.jpg`,
	talents: Array.from({ length: 5 * COLS }, (_, index) => ({
		fieldName: `talent${index}`,
		fancyName: `Talent ${index}`,
		location: { rowIdx: Math.floor(index / COLS), colIdx: index % COLS },
		spellIds: [100 * index + 1, 100 * index + 2],
		maxPoints: 5,
	})),
});

const trees: TalentsConfig<Fake> = newTalentsConfig<Fake>([tree('First'), tree('Second'), tree('Third')]);

let talentsString: string;
const setValue = vi.fn((_player: Player<any>, next: string) => {
	talentsString = next;
});

const mount = (pickerTrees: TalentsConfig<any> = trees) => {
	const player = { getTalentsString: () => talentsString } as unknown as Player<any>;
	const host = { player } as never;
	const config = {
		id: 'talents-picker',
		trees: pickerTrees,
		getValue: () => talentsString,
		setValue,
	};
	return render(
		<SimHostProvider host={host}>
			<TalentsPicker config={config} />
		</SimHostProvider>,
	);
};

const talents = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-testid="talent-picker-root"]'));
const remaining = () => document.querySelector('label')!.textContent!.match(/\d+$/)?.[0];

beforeEach(() => {
	vi.useFakeTimers();
	talentsString = '';
	setValue.mockClear();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('TalentsPicker container', () => {
	it('counts down from the point cap across every tree', () => {
		talentsString = '5-5-5';
		mount();
		expect(remaining()).toBe('46');
	});
});

describe('TalentsPicker first tree in view', () => {
	const box = (left: number, width: number) => ({ left, width }) as DOMRect;

	it('centres the middle tree once the trees show, and not again', () => {
		FakeIntersectionObserver.instances = [];
		vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
		const { getByTestId } = mount();
		vi.unstubAllGlobals();
		const trees = getByTestId('talents-picker-trees');
		vi.spyOn(trees, 'getBoundingClientRect').mockReturnValue(box(0, 390));
		vi.spyOn(trees.children[1], 'getBoundingClientRect').mockReturnValue(box(320, 300));
		const observer = FakeIntersectionObserver.instances.find(({ observe }) => observe.mock.calls.some(([element]) => element === trees))!;

		// The tab mounts hidden.
		observer.fire({ isIntersecting: false });
		expect(trees.scrollLeft).toBe(0);
		expect(observer.disconnect).not.toHaveBeenCalled();

		observer.fire({ isIntersecting: true });
		expect(trees.scrollLeft).toBe(275);
		expect(observer.disconnect).toHaveBeenCalled();
	});
});

describe('TalentsPicker round trip', () => {
	const MAGE_DEFAULT = '2500052300030150330125--053500031003001';

	it('hands a real TBC default back byte-identically, empty middle tree and all', () => {
		talentsString = MAGE_DEFAULT;
		mount(mageTalentsConfig);

		expect(remaining()).toBe('0');
		fireEvent.mouseDown(talents()[0], { button: 0 });
		expect(setValue).toHaveBeenLastCalledWith(expect.anything(), MAGE_DEFAULT);
	});

	it('restores the original string after a point is taken back and spent again', () => {
		talentsString = MAGE_DEFAULT;
		mount(mageTalentsConfig);

		const spent = talents().findIndex(el => Number(el.dataset.points) > 0);
		fireEvent.mouseDown(talents()[spent], { button: 2 });
		expect(talentsString).not.toBe(MAGE_DEFAULT);

		fireEvent.mouseDown(talents()[spent], { button: 0 });
		expect(talentsString).toBe(MAGE_DEFAULT);
	});

	it('keeps the points of an imported build the game would not allow, and marks what is broken', () => {
		talentsString = '4000' + '0000' + '5';
		mount();

		expect(remaining()).toBe('52');
		expect(talents()[8].dataset).toMatchObject({ points: '5', broken: 'true' });
		expect(setValue).not.toHaveBeenCalled();
	});
});

describe('TalentsPicker wowhead tooltip', () => {
	afterEach(() => {
		delete (window as unknown as { WH?: unknown }).WH;
		vi.restoreAllMocks();
	});

	// A talent's href moves to the next rank's spell, but the tooltip already showing under the pointer would not.
	it('re-opens the hovered talent tooltip after a click changes its rank', () => {
		const triggerTooltip = vi.fn();
		(window as unknown as { WH: unknown }).WH = { Tooltips: { triggerTooltip } };
		mount();
		vi.spyOn(document, 'elementFromPoint').mockReturnValue(talents()[0]);
		document.dispatchEvent(new MouseEvent('mousemove', { clientX: 5, clientY: 5 }));
		triggerTooltip.mockClear();

		const hrefAtTrigger: Array<string | null> = [];
		triggerTooltip.mockImplementation((link: Element) => hrefAtTrigger.push(link.getAttribute('href')));

		fireEvent.mouseDown(talents()[0], { button: 0 });
		fireEvent.mouseDown(talents()[0], { button: 0 });

		expect(triggerTooltip).toHaveBeenCalledWith(talents()[0]);
		// By the time it re-opens, the link already points at the rank just reached.
		expect(hrefAtTrigger).toEqual([expect.stringMatching(/spell=1$/), expect.stringMatching(/spell=2$/)]);
	});
});

describe('TalentsPicker copy button', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('copies the talents string as it reads at click time', () => {
		const writeText = vi.fn(() => Promise.resolve());
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		mount();
		talentsString = 'after';

		fireEvent.click(document.querySelector('[data-testid="talents-picker-actions"] button')!);

		expect(writeText.mock.calls).toEqual([['after']]);
	});
});
