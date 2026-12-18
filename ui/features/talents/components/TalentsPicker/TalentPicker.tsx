import { ActionId } from '@sim/proto/action_id';
import type { TalentConfig } from '@sim/talents/config';
import { externalRel } from '@sim/utils/links';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { isRightClick } from '@ui-kit/utils/dom';
import { useEffect, useRef } from 'react';

export interface TalentPickerProps<TalentsProto> {
	config: TalentConfig<TalentsProto>;
	points: number;
	canAdd: boolean;
	allPointsSpent: boolean;
	zIndex?: number;
	onSetPoints: (newPoints: number) => void;
}

const LONG_TOUCH_MS = 750;
const TAP_SLOP_PX = 10;

const spellIdForPoints = <TalentsProto,>(config: TalentConfig<TalentsProto>, points: number): number =>
	config.spellIds[Math.max(0, points - 1)] ?? config.spellIds[0];

export const TalentPicker = <TalentsProto,>({ config, points, canAdd, allPointsSpent, zIndex, onSetPoints }: TalentPickerProps<TalentsProto>) => {
	const rootRef = useRef<HTMLAnchorElement>(null);
	const { iconUrl, href } = useActionId(ActionId.fromSpellId(spellIdForPoints(config, points)));
	const isFull = points >= config.maxPoints;

	const spend = () => onSetPoints(points + 1);
	const unspend = () => onSetPoints(points - 1);
	const clear = () => onSetPoints(0);
	// A tap cycles rather than selects: past the last rank it wraps back to nothing (talents_picker.tsx:410-414).
	const cycle = () => onSetPoints(points + 1 > config.maxPoints ? 0 : points + 1);

	// The native listeners are attached once, so they read the current handlers through a ref rather than re-attaching on every talents-string change.
	const handlers = useRef({ spend, unspend, clear, cycle });
	handlers.current = { spend, unspend, clear, cycle };

	useEffect(() => {
		const elem = rootRef.current;
		if (!elem) return;

		let timer: number | undefined;
		let tracking = false;
		let startX = 0;
		let startY = 0;
		const abort = () => {
			clearTimeout(timer);
			timer = undefined;
			tracking = false;
		};
		const onTouchStart = (event: TouchEvent) => {
			abort();
			if (event.touches.length !== 1) return;
			tracking = true;
			startX = event.touches[0].clientX;
			startY = event.touches[0].clientY;
			timer = window.setTimeout(() => {
				timer = undefined;
				handlers.current.clear();
			}, LONG_TOUCH_MS);
		};
		const onTouchMove = (event: TouchEvent) => {
			if (!tracking) return;
			const touch = event.touches[0];
			if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > TAP_SLOP_PX) abort();
		};
		// A second finger anywhere, even off this talent, turns the touch into a pinch or a scroll.
		const onAnyTouchStart = (event: TouchEvent) => {
			if (event.touches.length > 1) abort();
		};
		const onTouchEnd = (event: TouchEvent) => {
			// Cancelling the release keeps the browser from following it with a mousedown, which would spend a second point.
			if (event.cancelable) event.preventDefault();
			if (!tracking) return;
			// The long press already fired and cleared the timer; releasing must not then re-spend it.
			const tapped = timer !== undefined;
			abort();
			if (tapped) handlers.current.cycle();
		};

		// touchstart stays uncancelled so a swipe that starts on a talent still scrolls the page and the trees.
		elem.addEventListener('touchstart', onTouchStart, { passive: true });
		elem.addEventListener('touchmove', onTouchMove, { passive: true });
		elem.addEventListener('touchend', onTouchEnd, { passive: false });
		elem.addEventListener('touchcancel', abort);
		document.addEventListener('touchstart', onAnyTouchStart, { capture: true, passive: true });
		return () => {
			abort();
			elem.removeEventListener('touchstart', onTouchStart);
			elem.removeEventListener('touchmove', onTouchMove);
			elem.removeEventListener('touchend', onTouchEnd);
			elem.removeEventListener('touchcancel', abort);
			document.removeEventListener('touchstart', onAnyTouchStart, { capture: true });
		};
	}, []);

	return (
		<a
			ref={rootRef}
			className="ui-talent-picker-root"
			data-testid="talent-picker-root"
			href={href || undefined}
			rel={externalRel(href, undefined)}
			data-whtticon="false"
			data-points={String(points)}
			data-max-points={String(config.maxPoints)}
			data-can-add={String(canAdd)}
			data-full={String(isFull)}
			data-all-spent={String(allPointsSpent)}
			style={{
				gridRow: config.location.rowIdx + 1,
				gridColumn: config.location.colIdx + 1,
				zIndex,
				backgroundImage: iconUrl ? `url('${iconUrl}')` : undefined,
			}}
			// The anchor is a wowhead link, so following it has to be suppressed; and `mousedown` rather than `click` is what commits, which is why a right click reaches it at all.
			onClick={event => event.preventDefault()}
			draggable={false}
			onContextMenu={event => event.preventDefault()}
			onMouseDown={event => (isRightClick(event.nativeEvent) ? handlers.current.unspend() : handlers.current.spend())}>
			<span className="ui-talent-picker-points" data-testid="talent-picker-points">
				{points}/{config.maxPoints}
			</span>
		</a>
	);
};
