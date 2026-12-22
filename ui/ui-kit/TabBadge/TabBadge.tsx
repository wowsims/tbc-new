export interface TabBadgeProps {
	label?: string;
	testId?: string;
}

// The space keeps the badge a word of its own in the tab's text; a tab lays its content out as flex items and shows no
// gap for it, so the margin sets the badge off.
export const TabBadge = ({ label, testId = 'tab-badge' }: TabBadgeProps) =>
	label ? (
		<>
			{' '}
			<sup className="ml-1 text-[0.7em] text-success" data-testid={testId}>
				{label}
			</sup>
		</>
	) : null;
