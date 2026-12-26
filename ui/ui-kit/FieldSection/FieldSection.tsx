import { FieldGrid } from '@ui-kit/FieldGrid';
import type { ReactNode } from 'react';

export interface FieldSectionProps {
	title: ReactNode;
	/** On/off settings, two to a row below the fields, so a checkbox never sits beside a field. */
	flags?: ReactNode;
	testId?: string;
	children?: ReactNode;
}

export const FieldSection = ({ title, flags, testId = 'field-section', children }: FieldSectionProps) => (
	<section data-testid={testId} className="flex min-w-0 flex-col gap-2">
		<h4 className="border-b border-border-muted pb-1 text-xs font-semibold tracking-wide text-muted">{title}</h4>
		{children}
		{flags && (
			// A flag's checkbox stays in its half, so a long name wraps instead of pushing it out.
			<FieldGrid columns={2} className="*:min-w-0 [&_.ui-field-label]:whitespace-normal">
				{flags}
			</FieldGrid>
		)}
	</section>
);
