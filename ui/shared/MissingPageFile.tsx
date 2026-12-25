import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Notice } from '@ui-kit/Notice';

/** Stands where the content of a page file would be, when the file failed to load. */
export const MissingPageFile = () => (
	<div className="flex flex-wrap items-center justify-center gap-4 p-4" data-testid="missing-page-file">
		<Notice level="warning">{i18n.t('sim.missing_page_file.message')}</Notice>
		<Button variant="outline-light" size="sm" onClick={() => location.reload()}>
			{i18n.t('sim.missing_page_file.reload_button')}
		</Button>
	</div>
);
