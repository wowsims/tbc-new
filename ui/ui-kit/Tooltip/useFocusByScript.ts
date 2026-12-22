import { useCallback, useEffect, useRef } from 'react';

const NAVIGATION_KEY = /^(Tab|Arrow|Home|End)/;

/**
 * Whether the current event is a focus no navigation key brought, such as a dialog taking focus as it opens or handing it back as
 * it closes. A tooltip opened by one would show with the pointer elsewhere and stay until the focus moves.
 */
export const useFocusByScript = (enabled: boolean): (() => boolean) => {
	const byScript = useRef(false);
	useEffect(() => {
		if (!enabled) return;
		let navigating = false;
		const onKeyDown = (event: KeyboardEvent) => {
			navigating = NAVIGATION_KEY.test(event.key);
		};
		const onPointerDown = () => {
			navigating = false;
		};
		const onFocusIn = () => {
			byScript.current = !navigating;
			setTimeout(() => {
				byScript.current = false;
			});
		};
		document.addEventListener('keydown', onKeyDown, true);
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('focusin', onFocusIn, true);
		return () => {
			document.removeEventListener('keydown', onKeyDown, true);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('focusin', onFocusIn, true);
		};
	}, [enabled]);
	return useCallback(() => byScript.current, []);
};
