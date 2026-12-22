import i18n from '@i18n/config';
import { formatToNumber } from '@sim/utils/format';
import { Spinner } from '@ui-kit/Spinner';
import { TooltipButton } from '@ui-kit/TooltipButton';
import clsx from 'clsx';
import type { ReactNode } from 'react';

// The `dl` a run card's count rows sit in, the label column first.
export const BULK_COUNT_LIST_CLASS = clsx('mb-0 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2');

export interface BulkCountRowProps {
	label: string;
	value: number;
	/** A spinner replaces the number while the count is not final. */
	pending: boolean;
	testId: string;
	/** A help icon after the label that opens this content. The icon's test id is `${testId}-help`. */
	help?: ReactNode;
}

// One label and number pair of a run card's count list. With help, the label and its icon sit like TotalIterations'.
export const BulkCountRow = ({ label, value, pending, testId, help }: BulkCountRowProps) => (
	<>
		<dt className={clsx('font-normal', help !== undefined && 'flex items-start gap-1 self-start')}>
			{help === undefined ? (
				label
			) : (
				<>
					<span>{label}</span>
					<span className="flex h-lh shrink-0 items-center">
						<TooltipButton tooltip={help} label={i18n.t('common.help')} testId={`${testId}-help`} />
					</span>
				</>
			)}
		</dt>
		<dd className={clsx('mb-0 flex min-h-lh items-center justify-end font-bold tabular-nums', help !== undefined && 'self-start')} data-testid={testId}>
			{pending ? <Spinner size="xs" /> : formatToNumber(value)}
		</dd>
	</>
);
