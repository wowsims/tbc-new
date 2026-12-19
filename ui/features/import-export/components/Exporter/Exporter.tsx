import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { kebabCase } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import { TextArea } from '@ui-kit/FormControl';
import { useCopyToClipboard } from '@ui-kit/hooks/useCopyToClipboard';
import { Icon } from '@ui-kit/Icon';
import { toastManager } from '@ui-kit/Toast';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { downloadString } from '@ui-kit/utils/dom';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { trackPageView } from '../../../../tracking/utils';
import { defaultExportCategories, type ExporterDefinition } from '../../exporters';
import { ExporterCategoryPickers } from './ExporterCategoryPickers';

export interface ExporterProps extends ExporterDefinition {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** A picker above the text. A `getData` of a new identity prints the text again, so the pick reaches it through a new callback. */
	children?: ReactNode;
}

export const Exporter = ({
	open,
	onOpenChange,
	title,
	allowDownload = false,
	downloadFileName = 'wowsims.json',
	downloadMimeType,
	selectCategories = false,
	getData,
	children,
}: ExporterProps) => {
	const host = useSimHost();
	const textRef = useRef<HTMLTextAreaElement>(null);
	const categories = useRef(defaultExportCategories());
	const [categoryRevision, setCategoryRevision] = useState(0);
	const onCategoryChange = useCallback(() => setCategoryRevision(revision => revision + 1), []);

	const [data, setData] = useState('');
	useEffect(
		() => {
			const result = open ? getData(host, categories.current) : '';
			if (typeof result === 'string') {
				setData(result);
				return;
			}
			let live = true;
			setData('');
			result.then(
				text => {
					if (live) setData(text);
				},
				(error: unknown) => {
					if (!live) return;
					toastManager.add({ variant: 'error', body: `Export error: ${error instanceof Error ? error.message : String(error)}` });
				},
			);
			return () => {
				live = false;
			};
		},
		// `categories` is a ref, so the revision counter is what says its contents moved.
		// oxlint-disable-next-line react-hooks/exhaustive-deps
		[open, categoryRevision, host, getData],
	);
	const dataRef = useRef(data);
	dataRef.current = data;

	useEffect(() => {
		if (textRef.current) textRef.current.value = data;
	}, [data]);

	useEffect(() => {
		if (!open) return;
		trackPageView(title, `/export/${kebabCase(title)}`);
	}, [open, title]);

	const copyTooltipId = useId();
	const { copy, copied } = useCopyToClipboard(() => dataRef.current);

	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			testId="exporter"
			title={title}
			footer={
				<>
					<Button className="w-48" data-testid="copy-button" onClick={copy} {...tooltipAnchorProps(copyTooltipId)}>
						<Icon name={copied ? 'check' : 'copy'} className="mr-1" />
						{copied ? i18n.t('common.copy_button.copied') : i18n.t('export.json.copy_button')}
					</Button>
					{allowDownload && (
						<Button className="ml-2 w-48" onClick={() => downloadString(dataRef.current, downloadFileName, downloadMimeType)}>
							<Icon name="download" style="base" className="mr-1" />
							{i18n.t('export.json.download_button')}
						</Button>
					)}
					<Tooltip id={copyTooltipId} content={i18n.t('export.json.copy_tooltip')} />
				</>
			}>
			{selectCategories && <ExporterCategoryPickers categories={categories.current} onChange={onCategoryChange} />}
			{children}
			{/* `defaultValue` for the mount, the effect above for a change while open: the popup mounts a commit after the effect first runs, so a ref write alone leaves the box empty. */}
			<TextArea
				spellCheck={false}
				className={clsx(children ? 'h-[30vh]' : 'h-[60vh]', 'w-full resize-none')}
				data-testid="exporter-textarea"
				ref={textRef}
				defaultValue={data}
			/>
		</Dialog>
	);
};
