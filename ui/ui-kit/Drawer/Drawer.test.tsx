import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { DrawerProps } from './Drawer';
import { Drawer } from './Drawer';

const mount = (props: Partial<DrawerProps> = {}) =>
	render(
		<Drawer trigger={<button type="button">Open</button>} modal={false} {...props}>
			Content
		</Drawer>,
	);

describe('Drawer', () => {
	it.each([
		['stays open on an outside press the caller claims', true],
		['closes on an outside press the caller does not claim', false],
	])('%s', (_name, claimed) => {
		const onOpenChange = vi.fn();
		const outside = document.body.appendChild(document.createElement('button'));
		mount({ open: true, onOpenChange, ignoreOutsidePress: () => claimed });

		fireEvent.pointerDown(outside);
		fireEvent.mouseDown(outside);
		fireEvent.pointerUp(outside);
		fireEvent.mouseUp(outside);
		fireEvent.click(outside);

		if (claimed) expect(onOpenChange).not.toHaveBeenCalled();
		else expect(onOpenChange).toHaveBeenCalledWith(false);
		outside.remove();
	});
});
