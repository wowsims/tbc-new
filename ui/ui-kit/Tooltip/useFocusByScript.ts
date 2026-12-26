import { useCallback, useEffect, useRef } from 'react';

const NAVIGATION_KEY = /^(Tab|Arrow|Home|End)/;

/**
 * Whether the current event is a focus no navigation key brought, such as a dialog taking focus as it opens or handing it back as
 * it closes. A tooltip opened by one would show with the pointer elsewhere and stay until the focus moves. A focus on what the
 * pointer is over is not one: a list focuses each row the pointer reaches, and the blur of the row before closes the
 * tooltip the pointer just opened, so this focus has to open it again.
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
		const onFocusIn = (event: FocusEvent) => {
			byScript.current = !navigating && !(event.target instanceof Element && event.target.matches(':hover'));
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
