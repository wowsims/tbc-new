import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ConfirmPopoverProps } from './ConfirmPopover';
import { ConfirmPopover } from './ConfirmPopover';

const renderOpen = (props: Partial<ConfirmPopoverProps>) => {
	const onOpenChange = vi.fn();
	render(
		<ConfirmPopover open onOpenChange={onOpenChange} {...props}>
			Delete saved gear &apos;Pre-raid&apos;?
		</ConfirmPopover>,
	);
	return { onOpenChange };
};

describe('ConfirmPopover', () => {
	it('confirms, then closes', () => {
		const calls: string[] = [];
		const onConfirm = vi.fn(() => calls.push('confirm'));
		const { onOpenChange } = renderOpen({ onConfirm });
		onOpenChange.mockImplementation((open: boolean) => calls.push(`open:${open}`));

		fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));

		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(calls).toEqual(['confirm', 'open:false']);
	});
});
