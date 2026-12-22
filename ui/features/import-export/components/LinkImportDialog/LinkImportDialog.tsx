import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { LinkImportPrompt, PendingLinkImport } from '@sim/state/link_import_prompt';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import { useRef, useState, useSyncExternalStore } from 'react';

import { CATEGORY_OPTIONS } from '../../exporters/categories';
import { CategoryPickerGrid } from '../CategoryPickerGrid';

export interface LinkImportDialogProps {
	prompt: LinkImportPrompt;
}

type Categories = PendingLinkImport['categories'];

/** Asks which of the categories a held sim link would change to import. Closing it in any way cancels the link. */
export const LinkImportDialog = ({ prompt }: LinkImportDialogProps) => {
	const pending = useSyncExternalStore(prompt.subscribe, prompt.getPending);
	// The dialog opens on its description, which a screen reader reads out and which shows no focus ring.
	const descriptionRef = useRef<HTMLParagraphElement>(null);
	// The ticks belong to one offer's list, so a new offer starts from all ticked again. Only the list is kept, not the
	// answered offer with its settings.
	const [ticks, setTicks] = useState<{ categories: Categories; selected: ReadonlySet<SimSettingCategories> }>({
		categories: [],
		selected: new Set(),
	});
	let selected = ticks.selected;
	if (pending && ticks.categories !== pending.categories) {
		selected = new Set(pending.categories);
		setTicks({ categories: pending.categories, selected });
	}

	// The answered offer's list stays while the dialog fades out.
	const categories = pending?.categories ?? ticks.categories;
	const options = CATEGORY_OPTIONS.filter(option => categories.includes(option.category));
	const ticked = categories.filter(category => selected.has(category));
	const toggle = (category: SimSettingCategories, on: boolean) => {
		const next = new Set(selected);
		if (on) next.add(category);
		else next.delete(category);
		setTicks({ categories, selected: next });
	};

	return (
		<Dialog
			open={pending != null}
			disableBackdropClose
			initialFocus={descriptionRef}
			onOpenChange={open => {
				if (!open) pending?.resolve(null);
			}}
			testId="link-import-dialog"
			size="md"
			title={i18n.t('import.link.title')}
			footer={
				<>
					<Button variant="outline-cancel" onClick={() => pending?.resolve(null)}>
						{i18n.t('import.link.cancel_button')}
					</Button>
					<Button variant="primary" className="ml-2" disabled={ticked.length === 0} onClick={() => pending?.resolve(ticked)}>
						{i18n.t('import.link.import_button')}
					</Button>
				</>
			}>
			<p ref={descriptionRef} tabIndex={-1} className="outline-none">
				{i18n.t('import.link.description')}
			</p>
			<CategoryPickerGrid options={options} idPrefix="link-import-" size="xs" isTicked={category => selected.has(category)} onChange={toggle} />
		</Dialog>
	);
};
