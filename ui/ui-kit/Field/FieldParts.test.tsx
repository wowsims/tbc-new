import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useField } from './hooks/useField';
import { Field } from './index';

/** Stands in for a picker's swatch: registers itself on `controlRef` the way an icon picker's own trigger does, and carries `field.labelId` back out so a test can compare it against the rendered label's id. */
const ControlProbe = ({ onClick }: { onClick: () => void }) => {
	const field = useField();
	return (
		<button
			type="button"
			data-testid="control"
			aria-labelledby={field.labelId}
			ref={node => {
				field.controlRef.current = node;
			}}
			onClick={onClick}
		/>
	);
};

describe('Field parts', () => {
	it('captions a group root with a span by default, and with a label when asked, both carrying the field labelId', () => {
		const { rerender } = render(
			<Field.Root id="elixirs" role="group">
				<Field.Label>Elixirs</Field.Label>
				<ControlProbe onClick={() => {}} />
			</Field.Root>,
		);
		expect(screen.getByTestId('form-label').tagName).toBe('SPAN');
		expect(screen.getByTestId('input-root').getElementsByTagName('label')).toHaveLength(0);
		expect(screen.getByTestId('form-label').id).toBe(screen.getByTestId('control').getAttribute('aria-labelledby'));

		rerender(
			<Field.Root id="elixirs" role="group">
				<Field.Label as="label">Elixirs</Field.Label>
				<ControlProbe onClick={() => {}} />
			</Field.Root>,
		);
		expect(screen.getByTestId('form-label').tagName).toBe('LABEL');
		expect(screen.getByTestId('form-label').id).toBe(screen.getByTestId('control').getAttribute('aria-labelledby'));
	});

	it('wraps a control that is not native, describing the wrapper and leaving the id to the control', () => {
		render(
			<Field.Root id="rotation-type">
				<Field.Description>How the rotation is chosen</Field.Description>
				<Field.Control testId="rotation-type-control">
					<button type="button">Simple</button>
				</Field.Control>
			</Field.Root>,
		);
		const wrapper = screen.getByTestId('rotation-type-control');
		expect(wrapper.tagName).toBe('DIV');
		expect(wrapper.hasAttribute('id')).toBe(false);
		expect(wrapper.getAttribute('aria-describedby')).toBe(screen.getByTestId('input-description').id);
		expect(within(wrapper).getByRole('button', { name: 'Simple' })).toBeTruthy();
	});

	it('shows a label tooltip on hover', async () => {
		render(
			<Field.Root>
				<Field.Label tooltip="Seconds of <b>human</b> reaction time">Cast Delay</Field.Label>
			</Field.Root>,
		);
		const label = screen.getByTestId('form-label');
		expect(label.getAttribute('data-tooltip-id')).toBeTruthy();

		fireEvent.mouseEnter(label);
		expect((await screen.findByText('human')).tagName).toBe('B');
		expect((await screen.findByRole('tooltip')).className).toContain('react-tooltip__place-top');
	});
});
