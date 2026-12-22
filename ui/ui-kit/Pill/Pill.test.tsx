import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Pill, PillButton } from './Pill';

describe('Pill', () => {
	it('passes other span props through, so it can anchor a tooltip', () => {
		render(<Pill testId="delta" data-tooltip-id="tip" aria-label="Delta" />);

		expect(screen.getByTestId('delta').getAttribute('data-tooltip-id')).toBe('tip');
		expect(screen.getByLabelText('Delta')).toBe(screen.getByTestId('delta'));
	});

	it('renders PillButton as a button for a pill that toggles', () => {
		render(
			<PillButton tone="positive" size="xs" aria-pressed="mixed">
				Undead
			</PillButton>,
		);

		const button = screen.getByRole('button', { name: 'Undead' });
		expect(button).toBe(screen.getByTestId('pill'));
		expect(button.getAttribute('aria-pressed')).toBe('mixed');
	});
});
