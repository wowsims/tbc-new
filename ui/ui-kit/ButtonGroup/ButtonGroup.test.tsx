import { render, screen } from '@testing-library/react';
import { Button } from '@ui-kit/Button';
import { describe, expect, it } from 'vitest';

import { ButtonGroup } from './ButtonGroup';

describe('ButtonGroup', () => {
	it('renders a group role, which a caller can override', () => {
		render(
			<>
				<ButtonGroup data-testid="group" />
				<ButtonGroup role="toolbar" data-testid="toolbar" />
			</>,
		);
		expect(screen.getByTestId('group').getAttribute('role')).toBe('group');
		expect(screen.getByTestId('toolbar').getAttribute('role')).toBe('toolbar');
	});

	it('sizes its buttons over their own size, and leaves them alone without one', () => {
		render(
			<>
				<ButtonGroup size="sm">
					<Button size="md">Sized</Button>
				</ButtonGroup>
				<ButtonGroup>
					<Button size="md">Own</Button>
				</ButtonGroup>
			</>,
		);
		expect(screen.getByRole('button', { name: 'Sized' }).getAttribute('data-size')).toBe('sm');
		expect(screen.getByRole('button', { name: 'Own' }).getAttribute('data-size')).toBe('md');
	});
});
