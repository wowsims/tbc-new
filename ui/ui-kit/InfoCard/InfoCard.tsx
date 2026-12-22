import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface InfoCardProps {
	children?: ReactNode;
	testId?: string;
}

export interface InfoCardHeaderProps {
	title: ReactNode;
	/** Sits at the row's far end, beside the title: a `Pill` naming where the data comes from, say. */
	badge?: ReactNode;
}

export interface InfoCardSectionProps {
	/** Halves the padding, for a section whose content brings its own: a table, say. */
	dense?: boolean;
	/** False drops the rule above and the top padding, so the section reads as part of the header or the section before it. */
	rule?: boolean;
	className?: string;
	children?: ReactNode;
}

const Root = ({ children, testId = 'info-card' }: InfoCardProps) => (
	<div data-testid={testId} className="w-md max-w-tooltip-sm overflow-hidden text-left text-foreground">
		{children}
	</div>
);
Root.displayName = 'InfoCard';

const Header = ({ title, badge }: InfoCardHeaderProps) => (
	<div className="flex items-baseline justify-between gap-2 px-2 py-2">
		<span className="text-sm font-semibold">{title}</span>
		{badge}
	</div>
);
Header.displayName = 'InfoCard.Header';

const Section = ({ dense = false, rule = true, className, children }: InfoCardSectionProps) => (
	<div className={clsx(rule ? ['border-t border-border-muted', dense ? 'p-1' : 'px-2 py-2'] : dense ? 'px-1 pb-1' : 'px-2 pb-2', className)}>{children}</div>
);
Section.displayName = 'InfoCard.Section';

/** A tooltip-wide card: a header row, then sections split by a rule unless a section turns its rule off. */
export const InfoCard = Object.assign(Root, { Header, Section });
