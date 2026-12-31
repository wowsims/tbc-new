import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { type Ref, useImperativeHandle, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { IconPicker, type IconPickerProps } from './IconPicker';

const buffIcon: ResolvedIcon = { iconUrl: 'buff.jpg', name: 'Buff', href: 'https://www.wowhead.com/spell=1' };
const improvedIcon: ResolvedIcon = { iconUrl: 'improved.jpg', name: 'Improved Buff', href: 'https://www.wowhead.com/spell=2' };
const improvedIcon2: ResolvedIcon = { iconUrl: 'greater.jpg', name: 'Greater Buff', href: 'https://www.wowhead.com/spell=3' };

interface HarnessHandle {
	set: (next: number) => void;
}

type HarnessProps = Omit<IconPickerProps, 'value' | 'onChange'> & {
	initial?: number;
	onChange?: (next: number) => void;
	ref?: Ref<HarnessHandle>;
};

/** Holds the value the way a caller does, and lets a test move it underneath the picker. */
const Harness = ({ initial = 0, onChange, ref, ...props }: HarnessProps) => {
	const [value, setValue] = useState(initial);
	useImperativeHandle(ref, () => ({ set: setValue }), []);
	return (
		<IconPicker
			{...props}
			value={value}
			onChange={next => {
				setValue(next);
				onChange?.(next);
			}}
		/>
	);
};

const mount = (props: Partial<HarnessProps> = {}) => {
	const handle: { current: HarnessHandle | null } = { current: null };
	const onChange = vi.fn();
	const view = render(<Harness states={2} icon={buffIcon} onChange={onChange} ref={handle} {...props} />);
	return { ...view, onChange, set: (next: number) => act(() => handle.current!.set(next)) };
};

// By role would miss them: an <a> without an href has no `link` role.
const allAnchors = () => Array.from(document.querySelectorAll('a'));
const mainAnchor = () => screen.getByTestId('icon-picker-root');

describe('IconPicker', () => {
	it('clicks the swatch when its label is clicked, cycling the value exactly once', () => {
		const { onChange } = mount({ states: 3, label: 'Buff' });
		fireEvent.click(screen.getByTestId('form-label'));
		expect(onChange).toHaveBeenCalledOnce();
		expect(onChange).toHaveBeenLastCalledWith(1);
	});

	it('grows the anchor count as each improved anchor mounts once its own states gate is met', () => {
		const { rerender } = render(<IconPicker states={2} icon={buffIcon} improvedIcon={improvedIcon} value={0} onChange={() => {}} />);
		expect(allAnchors()).toHaveLength(1);

		rerender(<IconPicker states={3} icon={buffIcon} improvedIcon={improvedIcon} value={0} onChange={() => {}} />);
		expect(allAnchors()).toHaveLength(2);

		rerender(<IconPicker states={4} icon={buffIcon} improvedIcon={improvedIcon} improvedIcon2={improvedIcon2} value={0} onChange={() => {}} />);
		expect(allAnchors()).toHaveLength(3);
	});

	it.each([
		['', 3, 1],
		['3', 4, 3],
		['1', 0, 1],
	])('shows counter %j for states %i at value %i, without an improved icon', (counter, states, initial) => {
		mount({ states, initial });
		expect(mainAnchor().textContent).toBe(counter);
	});

	it('left-clicks to the next state and rolls over to 0 at the top', () => {
		const { onChange } = mount({ states: 3 });

		fireEvent.click(mainAnchor());
		expect(onChange).toHaveBeenLastCalledWith(1);

		fireEvent.click(mainAnchor());
		expect(onChange).toHaveBeenLastCalledWith(2);

		fireEvent.click(mainAnchor());
		expect(onChange).toHaveBeenLastCalledWith(0);
	});

	it('counts up without a top at states 0', () => {
		const { onChange } = mount({ states: 0, initial: 7 });
		fireEvent.click(mainAnchor());
		expect(onChange).toHaveBeenLastCalledWith(8);
	});

	it('right-clicks via mousedown(button 2) to the previous state and rolls over to the top', () => {
		const { onChange } = mount({ states: 3, initial: 1 });

		fireEvent.mouseDown(mainAnchor(), { button: 2 });
		expect(onChange).toHaveBeenLastCalledWith(0);

		fireEvent.mouseDown(mainAnchor(), { button: 2 });
		expect(onChange).toHaveBeenLastCalledWith(2);
	});

	it('does not change the value on a plain mousedown (button 0)', () => {
		const { onChange } = mount({ states: 3, initial: 1 });
		fireEvent.mouseDown(mainAnchor(), { button: 0 });
		expect(onChange).not.toHaveBeenCalled();
	});

	it('suppresses the browser context menu', () => {
		mount();
		// fireEvent returns false when preventDefault() was called.
		expect(fireEvent.contextMenu(mainAnchor())).toBe(false);
	});

	// A quadstate icon carries two proto fields, and the second badge is the only affordance that a
	// fourth state exists.
	it('keeps both improved anchors visible, marking only the ones the value has reached', () => {
		const { set } = mount({ states: 4, improvedIcon, improvedIcon2, initial: 3 });
		const [, improved1, improved2] = allAnchors();
		expect(improved1.hidden).toBe(false);
		expect(improved2.hidden).toBe(false);
		expect(improved1.hasAttribute('data-active')).toBe(true);
		expect(improved2.hasAttribute('data-active')).toBe(true);

		set(1);
		expect(improved1.hidden).toBe(false);
		expect(improved2.hidden).toBe(false);
		expect(improved1.hasAttribute('data-active')).toBe(false);
		expect(improved2.hasAttribute('data-active')).toBe(false);
	});

	it('renders an improved anchor only for an improved icon it was given', () => {
		mount({ states: 4, initial: 2, improvedIcon2 });
		expect(screen.queryByTestId('icon-input-improved1')).toBeNull();
		expect(screen.getByTestId('icon-input-improved2').hidden).toBe(false);
	});

	it('activates the second improved anchor at value 3, and drops it entirely below states 4', () => {
		const { rerender } = render(
			<IconPicker states={4} icon={buffIcon} improvedIcon={improvedIcon} improvedIcon2={improvedIcon2} value={2} onChange={() => {}} />,
		);
		expect(allAnchors()[2].hasAttribute('data-active')).toBe(false);

		rerender(<IconPicker states={4} icon={buffIcon} improvedIcon={improvedIcon} improvedIcon2={improvedIcon2} value={3} onChange={() => {}} />);
		expect(allAnchors()[2].hasAttribute('data-active')).toBe(true);

		rerender(<IconPicker states={3} icon={buffIcon} improvedIcon={improvedIcon} value={3} onChange={() => {}} />);
		expect(allAnchors()).toHaveLength(2);
		expect(allAnchors()[1].hidden).toBe(false);
	});

	// Dimming a swatch does not stop pointer events.
	it('changes nothing on a left or right click while disabled', () => {
		const { onChange } = mount({ states: 3, initial: 1, disabled: true });

		fireEvent.click(mainAnchor());
		fireEvent.mouseDown(mainAnchor(), { button: 2 });
		expect(onChange).not.toHaveBeenCalled();
	});

	// The improved icons are anchors of their own, so without the handlers a click on one would follow its wowhead link and leave the value alone.
	it('left-clicks, right-clicks and suppresses the context menu from an improved anchor as well', () => {
		const { onChange } = mount({ states: 3, improvedIcon, initial: 1 });
		const improved = screen.getByTestId('icon-input-improved1');

		// fireEvent returns false when preventDefault() was called.
		expect(fireEvent.click(improved)).toBe(false);
		expect(onChange).toHaveBeenLastCalledWith(2);

		fireEvent.mouseDown(improved, { button: 2 });
		expect(onChange).toHaveBeenLastCalledWith(1);

		expect(fireEvent.contextMenu(improved)).toBe(false);
		expect(onChange).toHaveBeenCalledTimes(2);
	});
});
