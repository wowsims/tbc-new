import clsx, { type ClassValue } from 'clsx';
import { type ComponentPropsWithoutRef, forwardRef } from 'react';

const COLUMNS = {
	2: 'grid-cols-2',
	3: 'grid-cols-3',
	4: 'grid-cols-4',
	5: 'grid-cols-5',
} as const;

export interface FieldGridProps extends Omit<ComponentPropsWithoutRef<'div'>, 'className'> {
	/** A fixed column count at every width. Without it the grid fits as many 130px columns as the width holds. */
	columns?: keyof typeof COLUMNS;
	className?: ClassValue;
	testId?: string;
}

export const FieldGrid = forwardRef<HTMLDivElement, FieldGridProps>(({ columns, className, testId, ...props }, ref) => (
	<div ref={ref} className={clsx('ui-field-grid', columns && COLUMNS[columns], className)} data-testid={testId} {...props} />
));
FieldGrid.displayName = 'FieldGrid';
