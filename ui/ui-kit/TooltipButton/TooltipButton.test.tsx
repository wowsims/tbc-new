import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TooltipButton } from './TooltipButton';

describe('TooltipButton', () => {
	it('takes its accessible name from a string tooltip, or from the label a rich tooltip comes with', () => {
		render(
			<>
				<TooltipButton tooltip="What this does" />
				<TooltipButton tooltip={<b>Rich</b>} label="Help" />
			</>,
		);
		expect(screen.getByRole('button', { name: 'What this does' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Help' })).toBeTruthy();
	});

	it('shows its tooltip on hover and nothing before', () => {
		render(<TooltipButton tooltip="What this does" />);
		expect(screen.queryByText('What this does')).toBeNull();

		fireEvent.mouseEnter(screen.getByRole('button'));
		expect(screen.getByText('What this does')).toBeTruthy();
	});

	it('gives each button its own tooltip', () => {
		render(
			<>
				<TooltipButton tooltip="First" />
				<TooltipButton tooltip="Second" />
			</>,
		);
		const [first, second] = screen.getAllByRole('button');
		expect(first.dataset.tooltipId).not.toBe(second.dataset.tooltipId);

		fireEvent.mouseEnter(second);
		expect(screen.getByText('Second')).toBeTruthy();
		expect(screen.queryByText('First')).toBeNull();
	});
});
