import { fireEvent, waitFor } from '@testing-library/react';

// react-tooltip adds its hover listeners in an effect after the tooltip mounts and drops a hover within 50 ms of the
// one it last heard, so a single hover can land unheard.
export const hoverUntil = (anchor: Element, assert: () => void) =>
	waitFor(() => {
		fireEvent.mouseEnter(anchor);
		assert();
	});
