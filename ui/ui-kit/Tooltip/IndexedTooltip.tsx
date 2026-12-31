import type { ReactNode } from 'react';

import { LocaleHtml } from './LocaleHtml';
import { Tooltip, type TooltipProps } from './Tooltip';

export interface IndexedTooltipProps<T> extends Omit<TooltipProps, 'content' | 'render' | 'padded'> {
	items: ReadonlyArray<T>;
	/** The anchor attribute holding the hovered item's index into `items`. */
	indexAttribute: string;
	/**
	 * A node for the hovered item, which frames itself: the tooltip drops its padding and width cap. A nullish return
	 * shows the anchor's `data-tooltip-content` as locale markup instead.
	 */
	renderItem?: (item: T) => ReactNode;
}

/** One tooltip for a list of anchors that each name an item by index. */
export const IndexedTooltip = <T,>({ items, indexAttribute, renderItem, maxWidth, ...props }: IndexedTooltipProps<T>) => (
	<Tooltip
		{...props}
		maxWidth={renderItem ? 'max-w-none' : maxWidth}
		padded={!renderItem}
		render={({ content, activeAnchor }) => {
			const index = activeAnchor?.getAttribute(indexAttribute);
			const item = index == null ? undefined : items[Number(index)];
			return (item === undefined ? undefined : renderItem?.(item)) ?? (typeof content === 'string' && content ? <LocaleHtml html={content} /> : null);
		}}
	/>
);
