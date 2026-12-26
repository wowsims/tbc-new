import { fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CheckTile, type CheckTileProps } from './CheckTile';

const changes = vi.fn<(checked: boolean) => void>();
const opened = vi.fn();

const renderTile = (props: Partial<CheckTileProps> = {}) =>
	render(
		<CheckTile
			title={<span>Blackrock Spire</span>}
			meta="6 items · 3 sources"
			leading={<span>icon</span>}
			trailing={
				<>
					<span>tag</span>
					<button type="button" onClick={opened}>
						Sources
					</button>
					{createPortal(<span>in a popup</span>, document.body)}
				</>
			}
			value={false}
			onChange={changes}
			{...props}
		/>,
	);

const box = () => screen.getByRole('checkbox');

beforeEach(() => {
	changes.mockClear();
	opened.mockClear();
});

describe('CheckTile', () => {
	it('names the box by its title and describes it by its meta', () => {
		renderTile();
		expect(screen.getByRole('checkbox', { name: 'Blackrock Spire' })).toBe(box());
		expect(document.getElementById(box().getAttribute('aria-describedby')!)!.textContent).toBe('6 items · 3 sources');
	});

	it('names the box by its aria-label when the title holds more than the name', () => {
		renderTile({ title: <span>Reiver Claws BoE</span>, 'aria-label': 'Reiver Claws' });
		expect(screen.getByRole('checkbox', { name: 'Reiver Claws' })).toBe(box());
	});

	it('ticks from a press on the title, the meta, the leading or the trailing text, and once from the box', () => {
		renderTile();
		for (const text of ['Blackrock Spire', '6 items · 3 sources', 'icon', 'tag']) fireEvent.click(screen.getByText(text));
		expect(changes.mock.calls).toEqual([[true], [true], [true], [true]]);

		changes.mockClear();
		fireEvent.click(box());
		expect(changes.mock.calls).toEqual([[true]]);
	});

	it('leaves a press on a control inside it, or in a popup it portals, to that control', () => {
		renderTile();
		fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
		fireEvent.click(screen.getByText('in a popup'));
		expect(opened).toHaveBeenCalledTimes(1);
		expect(changes).not.toHaveBeenCalled();
	});

	it('leaves a press on a control that is no button, and one that starts on a control and ends on the text', () => {
		renderTile({ trailing: <span role="switch" aria-checked={false} tabIndex={0} /> });
		fireEvent.click(screen.getByRole('switch'));
		expect(changes).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByRole('switch'));
		fireEvent.click(screen.getByTestId('check-tile'));
		expect(changes).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByText('Blackrock Spire'));
		fireEvent.click(screen.getByTestId('check-tile'));
		expect(changes.mock.calls).toEqual([[true]]);
	});

	it('unticks a ticked tile and ticks a mixed one', () => {
		const { unmount } = renderTile({ value: true });
		fireEvent.click(screen.getByText('Blackrock Spire'));
		expect(changes).toHaveBeenLastCalledWith(false);
		unmount();

		renderTile({ indeterminate: true });
		expect(box().getAttribute('aria-checked')).toBe('mixed');
		fireEvent.click(screen.getByText('Blackrock Spire'));
		expect(changes).toHaveBeenLastCalledWith(true);
	});

	it('ticks nothing while disabled, and marks the box disabled', () => {
		renderTile({ disabled: true });
		fireEvent.click(screen.getByText('Blackrock Spire'));
		fireEvent.click(box());
		expect(changes).not.toHaveBeenCalled();
		expect(box().getAttribute('aria-disabled')).toBe('true');
	});
});
