import { MoreSourcesPopover } from '@features/gear/components/MoreSourcesPopover';

export interface DropsSourceListProps {
	/** Empty renders nothing. */
	sources: readonly string[];
}

/** An item's first source, and a `+N` that lists every source in a popover when it has more. */
export const DropsSourceList = ({ sources }: DropsSourceListProps) => {
	const [first] = sources;
	if (first === undefined) return null;
	return (
		<span className="inline-flex min-w-0 items-center gap-1">
			<span className="min-w-0 truncate">{first}</span>
			{sources.length > 1 && (
				<MoreSourcesPopover count={sources.length - 1} triggerTestId="drops-source-more">
					<ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm" data-testid="drops-source-list">
						{sources.map((source, index) => (
							<li key={index}>{source}</li>
						))}
					</ul>
				</MoreSourcesPopover>
			)}
		</span>
	);
};
