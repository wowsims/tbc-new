import { Box } from '@ui-kit/Box';
import { useScrollMargin, useScrollParent, VirtualList } from '@ui-kit/VirtualList';
import clsx from 'clsx';
import { Fragment, type ReactNode, useRef } from 'react';

import { BulkResultTieGroup } from '../BulkResults/BulkResultTieGroup';

export interface BulkRankingBoxProps<T> {
	/** One row, or the rows of a tie group. */
	chain: readonly T[];
	renderRow: (row: T) => ReactNode;
	/** Spaces the box among its siblings. */
	className?: string;
}

/** One place of a boxed ranking: a row alone in a `Box`, or the rows of a tie group in the group's own box. */
export const BulkRankingBox = <T,>({ chain, renderRow, className }: BulkRankingBoxProps<T>) =>
	chain.length > 1 ? (
		<div className={className}>
			<BulkResultTieGroup boxed>
				{chain.map((row, rowIdx) => (
					<Fragment key={rowIdx}>{renderRow(row)}</Fragment>
				))}
			</BulkResultTieGroup>
		</div>
	) : (
		<Box className={className}>{renderRow(chain[0])}</Box>
	);

export interface BulkRankingListProps<T> {
	/** The ranking in order: each entry one row, or the rows of a tie group. */
	chains: readonly (readonly T[])[];
	renderRow: (row: T) => ReactNode;
	/** Each row alone and each tie group in its own box, as the Drops Items view draws them, in place of rules between rows. */
	boxed?: boolean;
}

// About one plain row. A tie group or a row with a note measures taller once it renders.
const ESTIMATED_RANKING_HEIGHT = 120;

// One entry per ranking, a row or a tie group, measured as it renders, since a note, a tie group or a wrapped name
// changes its height. The list scrolls with whatever scrolls the pane.
export const BulkRankingList = <T,>({ chains, renderRow, boxed = false }: BulkRankingListProps<T>) => {
	const listRef = useRef<HTMLDivElement>(null);
	const scroller = useScrollParent(listRef);
	const scrollMargin = useScrollMargin(listRef, scroller);

	// Each ranking sits alone in its list entry, so the gap and the rule the rows draw between siblings go on the entry.
	// The rows inside a tie group are siblings and draw their own.
	const renderRanking = (index: number) => {
		const chain = chains[index];
		const last = index === chains.length - 1;
		if (boxed) return <BulkRankingBox chain={chain} renderRow={renderRow} className={clsx(!last && 'mb-2')} />;
		if (chain.length > 1) {
			return (
				<BulkResultTieGroup>
					{chain.map((row, rowIdx) => (
						<Fragment key={rowIdx}>{renderRow(row)}</Fragment>
					))}
				</BulkResultTieGroup>
			);
		}
		const beforeGroup = (chains[index + 1]?.length ?? 0) > 1;
		return <div className={clsx(!last && 'mb-6', !last && !beforeGroup && 'border-b border-b-border pb-6')}>{renderRow(chain[0])}</div>;
	};

	return (
		<div ref={listRef}>
			<VirtualList
				measured
				count={chains.length}
				rowHeight={ESTIMATED_RANKING_HEIGHT}
				getScrollElement={() => scroller}
				scrollMargin={scrollMargin}
				renderRow={renderRanking}
			/>
		</div>
	);
};
