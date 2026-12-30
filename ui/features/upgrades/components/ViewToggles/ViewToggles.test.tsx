import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NO_VIEW_TOGGLES, type ViewSourceOptions } from '../../model/results_view';
import type { ViewTogglesProps } from './ViewToggles';

vi.mock('../../../../shared/pointer', () => ({ hasTouch: vi.fn(() => false) }));

const { ViewToggles } = await import('./ViewToggles');
const { hasTouch } = await import('../../../../shared/pointer');

loadEnglishBundles();
afterEach(() => vi.mocked(hasTouch).mockReturnValue(false));

const BOTH = { withSetPotential: true, onlyBis: true };
const NO_SOURCES: ViewTogglesProps['sources'] = { options: { raids: [], other: [] }, hidden: [], onToggle: vi.fn(), onSetHidden: vi.fn() };
const BLACK_TEMPLE: ViewSourceOptions = { raids: [{ key: 'Black Temple', count: 2 }], other: [] };

describe('ViewToggles', () => {
	it('renders nothing when the run offers no toggle', () => {
		expect(
			render(<ViewToggles offered={NO_VIEW_TOGGLES} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} />).container
				.innerHTML,
		).toBe('');
	});

	it('shows only the toggles on offer, each checked as set', () => {
		const { getByRole, queryByRole } = render(
			<ViewToggles offered={{ withSetPotential: true, onlyBis: false }} toggles={BOTH} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} />,
		);
		expect(getByRole('checkbox', { name: 'Set potential' }).getAttribute('aria-checked')).toBe('true');
		expect(queryByRole('checkbox', { name: 'BiS only' })).toBeNull();
	});

	it('reports which toggle changed', () => {
		const onChange = vi.fn();
		const { getByRole } = render(<ViewToggles offered={BOTH} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={onChange} sources={NO_SOURCES} />);
		fireEvent.click(getByRole('checkbox', { name: 'BiS only' }));
		expect(onChange).toHaveBeenCalledWith('onlyBis', true);
	});

	it('offers Filter by source after the toggles when the table has a source to filter', () => {
		const { getByRole, getByTestId } = render(
			<ViewToggles offered={BOTH} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={{ ...NO_SOURCES, options: BLACK_TEMPLE }} />,
		);
		const controls = [...getByTestId('upgrades-view-toggles').querySelectorAll('[data-testid]')].map(element => element.getAttribute('data-testid'));
		expect(controls.filter(id => id?.startsWith('upgrades-view-'))).toEqual([
			'upgrades-view-set-potential',
			'upgrades-view-only-bis',
			'upgrades-view-sources-button',
			'upgrades-view-sources-summary',
		]);
		expect(getByRole('button', { name: 'Filter by source' })).toBeTruthy();
	});

	it('shows only Filter by source when the run offers no toggle but the table has sources', () => {
		const { getByRole, queryByRole } = render(
			<ViewToggles
				offered={NO_VIEW_TOGGLES}
				toggles={NO_VIEW_TOGGLES}
				rankedPhase={3}
				onChange={vi.fn()}
				sources={{ ...NO_SOURCES, options: BLACK_TEMPLE }}
			/>,
		);
		expect(getByRole('button', { name: 'Filter by source' })).not.toBeNull();
		expect(queryByRole('checkbox', { name: 'Set potential' })).toBeNull();
		expect(queryByRole('checkbox', { name: 'BiS only' })).toBeNull();
	});

	it('leaves Filter by source out when the table has no source to filter', () => {
		const { queryByRole } = render(<ViewToggles offered={BOTH} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} />);
		expect(queryByRole('button', { name: 'Filter by source' })).toBeNull();
	});

	describe('the phase the BiS tags come from', () => {
		const showAt = (maxPhase: number, bisTagPhase: number | undefined) =>
			render(
				<ViewToggles
					offered={BOTH}
					toggles={NO_VIEW_TOGGLES}
					rankedPhase={maxPhase}
					bisTagPhase={bisTagPhase}
					onChange={vi.fn()}
					sources={NO_SOURCES}
				/>,
			);

		it('names the tags’ phase in the BiS only tooltip, not the ranked phase', async () => {
			showAt(5, 3);
			fireEvent.mouseEnter(screen.getByText('BiS only'));
			expect(await screen.findByText('Show only best-in-slot gear for Phase 3 (2.2 - T6).')).toBeTruthy();
			expect(screen.queryByText(/best-in-slot gear for Phase 5/)).toBeNull();
		});

		it('says under the toggles that the BiS list and default sets are from an older phase', () => {
			const { getByTestId } = showAt(5, 3);
			expect(getByTestId('upgrades-bis-phase-notice').textContent).toBe(
				'BiS list and default sets are from Phase 3 (2.2 - T6): wowsims has no Phase 5 (2.4 - SWP) set for this spec.',
			);
		});

		it('says nothing when the tags speak for the ranked phase or no set is a BiS set', () => {
			expect(showAt(3, 3).queryByTestId('upgrades-bis-phase-notice')).toBeNull();
			expect(showAt(3, undefined).queryByTestId('upgrades-bis-phase-notice')).toBeNull();
		});

		it('names the ranked phase in the tooltip when no set is a BiS set', async () => {
			showAt(4, undefined);
			fireEvent.mouseEnter(screen.getByText('BiS only'));
			expect(await screen.findByText('Show only best-in-slot gear for Phase 4 (2.3 - ZA).')).toBeTruthy();
		});
	});

	describe('on a touch screen, a question mark after each view option', () => {
		const onTouch = (offered: ViewTogglesProps['offered'], props: Partial<ViewTogglesProps> = {}) => {
			vi.mocked(hasTouch).mockReturnValue(true);
			return render(<ViewToggles offered={offered} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} {...props} />);
		};

		it('names each mark after its option', () => {
			const both = onTouch(BOTH);
			expect(both.getAllByTestId('upgrades-view-mark').map(mark => mark.getAttribute('aria-label'))).toEqual(['About Set potential', 'About BiS only']);
			expect(both.getByRole('button', { name: 'About Set potential' })).toBeTruthy();
			expect(both.getByRole('button', { name: 'About BiS only' })).toBeTruthy();
			both.unmount();

			expect(onTouch({ withSetPotential: true, onlyBis: false }).getAllByTestId('upgrades-view-mark')).toHaveLength(1);
		});

		it('opens the option’s explanation when its mark is pressed', () => {
			const { getByRole, getByTestId, unmount } = onTouch(BOTH);
			fireEvent.click(getByRole('button', { name: 'About Set potential' }));
			expect(
				within(getByTestId('upgrades-view-mark-popover')).getByText(
					"When on, a set piece's DPS gain includes the gain of equipping the other set pieces its set bonus needs, if that adds to the total.",
				),
			).toBeTruthy();
			unmount();

			const older = onTouch(BOTH, { rankedPhase: 5, bisTagPhase: 3 });
			fireEvent.click(older.getByRole('button', { name: 'About BiS only' }));
			expect(within(older.getByTestId('upgrades-view-mark-popover')).getByText('Show only best-in-slot gear for Phase 3 (2.2 - T6).')).toBeTruthy();
		});

		it('names each explanation after its option', () => {
			const { getByRole } = onTouch(BOTH);
			fireEvent.click(getByRole('button', { name: 'About BiS only' }));
			expect(getByRole('dialog', { name: 'BiS only' })).toBeTruthy();
		});

		it('leaves the option as it is when its mark is pressed', () => {
			const onChange = vi.fn();
			const { getByRole } = onTouch(BOTH, { toggles: { withSetPotential: true, onlyBis: false }, onChange });
			fireEvent.click(getByRole('button', { name: 'About Set potential' }));
			fireEvent.click(getByRole('button', { name: 'About BiS only' }));

			expect(onChange).not.toHaveBeenCalled();
			expect(getByRole('checkbox', { name: 'Set potential' }).getAttribute('aria-checked')).toBe('true');
			expect(getByRole('checkbox', { name: 'BiS only' }).getAttribute('aria-checked')).toBe('false');
		});

		it('puts no mark on a screen with no touch, and leaves the options’ markup as it was', () => {
			const { getByTestId, queryAllByTestId } = render(
				<ViewToggles offered={BOTH} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} />,
			);
			expect(queryAllByTestId('upgrades-view-mark')).toHaveLength(0);
			expect(getByTestId('upgrades-view-set-potential').hasAttribute('class')).toBe(false);
			expect(getByTestId('upgrades-view-only-bis').hasAttribute('class')).toBe(false);
		});
	});

	describe('on a touch screen, a line that says the marks can be tapped', () => {
		const HINT = 'Tap a question mark on this tab to see more detail.';

		it('gives its text before the view options', () => {
			vi.mocked(hasTouch).mockReturnValue(true);
			const { getByTestId } = render(<ViewToggles offered={BOTH} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={NO_SOURCES} />);
			const hint = getByTestId('upgrades-tap-hint');
			expect(hint.textContent).toBe(HINT);
			expect(hint.compareDocumentPosition(getByTestId('upgrades-view-toggles')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		});

		it.each([
			{ when: 'touch, both options offered', touch: true, offered: BOTH, options: NO_SOURCES.options, hints: 1, marks: 2 },
			{
				when: 'touch, only Set potential offered',
				touch: true,
				offered: { withSetPotential: true, onlyBis: false },
				options: NO_SOURCES.options,
				hints: 1,
				marks: 1,
			},
			{ when: 'touch, only Filter by source offered', touch: true, offered: NO_VIEW_TOGGLES, options: BLACK_TEMPLE, hints: 0, marks: 0 },
			{ when: 'no touch, both options offered', touch: false, offered: BOTH, options: NO_SOURCES.options, hints: 0, marks: 0 },
		])('shows the line exactly when a mark shows: $when', ({ touch, offered, options, hints, marks }) => {
			vi.mocked(hasTouch).mockReturnValue(touch);
			const { queryAllByTestId } = render(
				<ViewToggles offered={offered} toggles={NO_VIEW_TOGGLES} rankedPhase={3} onChange={vi.fn()} sources={{ ...NO_SOURCES, options }} />,
			);
			expect([queryAllByTestId('upgrades-tap-hint').length, queryAllByTestId('upgrades-view-mark').length]).toEqual([hints, marks]);
		});
	});
});
