import { Notice } from '@ui-kit/Notice';

// Why the selection gives no candidate, under a run card's count list.
export const BulkCountError = ({ error }: { error: string }) => (
	<div role="alert">
		<Notice level="error" className="text-sm text-danger" testId="bulk-combinations-error">
			{error}
		</Notice>
	</div>
);
