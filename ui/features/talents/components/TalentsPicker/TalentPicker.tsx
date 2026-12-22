import { useActionId } from '@sim/hooks/useActionId';
import { useTalentTooltipAnchor } from '@sim/hooks/useTalentTooltipAnchor';
import { ActionId } from '@sim/proto/action_id';
import type { TalentConfig } from '@sim/talents/config';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { isRightClick } from '@ui-kit/utils/dom';
import { useEffect, useRef } from 'react';

export interface TalentPickerProps<TalentsProto> {
	config: TalentConfig<TalentsProto>;
	points: number;
	canAdd: boolean;
	// Holds points the tier or the prerequisite above it does not allow.
	broken: boolean;
	allPointsSpent: boolean;
	zIndex?: number;
	onSetPoints: (newPoints: number) => void;
}

const LONG_TOUCH_MS = 750;
const TAP_SLOP_PX = 10;

export const TalentPicker = <TalentsProto,>({ config, points, canAdd, broken, allPointsSpent, zIndex, onSetPoints }: TalentPickerProps<TalentsProto>) => {
	const rootRef = useRef<HTMLAnchorElement>(null);
	// Every rank shares the first rank's icon, so spending a point does not re-seed the lookup and blank the
	// cell for a frame.
	const { iconUrl } = useActionId(ActionId.fromSpellId(config.spellIds[0]));
	const rankSpellId = config.spellIds[Math.max(points, 1) - 1] ?? config.spellIds[0];
	const href = ActionId.makeSpellUrl(rankSpellId);
	const tooltip = useTalentTooltipAnchor(rankSpellId);
	const isFull = points >= config.maxPoints;

	const spend = () => onSetPoints(points + 1);
	const unspend = () => onSetPoints(points - 1);
	const clear = () => onSetPoints(0);
	// A tap on a broken talent clears it, since it cannot take another point.
	const cycle = () => onSetPoints(broken || points + 1 > config.maxPoints ? 0 : points + 1);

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
			// The long press already fired and cleared the timer. Releasing must not then re-spend it.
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
		<GameAnchor
			ref={rootRef}
			className="ui-talent-picker-root"
			testId="talent-picker-root"
			href={href}
			data-points={String(points)}
			data-max-points={String(config.maxPoints)}
			data-can-add={String(canAdd)}
			data-broken={String(broken)}
			data-full={String(isFull)}
			data-all-spent={String(allPointsSpent)}
			data-whtticon="false"
			{...tooltip}
			style={{
				gridRow: config.location.rowIdx + 1,
				gridColumn: config.location.colIdx + 1,
				zIndex,
				backgroundImage: iconUrl ? `url('${iconUrl}')` : undefined,
			}}
			// `mousedown` rather than the click commits, which is why a right click reaches it at all, so the click only cancels the wowhead link.
			navigate={false}
			draggable={false}
			onContextMenu={event => event.preventDefault()}
			onMouseDown={event => (isRightClick(event.nativeEvent) ? handlers.current.unspend() : handlers.current.spend())}>
			<span className="ui-talent-picker-points" data-testid="talent-picker-points">
				{points}/{config.maxPoints}
			</span>
		</GameAnchor>
	);
};
