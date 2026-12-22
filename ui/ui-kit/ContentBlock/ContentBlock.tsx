import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { LocaleHtml } from '@ui-kit/Tooltip';
import { TooltipButton } from '@ui-kit/TooltipButton';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import { type ElementType, type ReactNode, type Ref, useId } from 'react';

export interface ContentBlockHeaderCollapsibleProps {
	expanded: boolean;
	onToggle: () => void;
}

export interface ContentBlockHeaderProps {
	title: string;
	className?: ClassValue;
	titleTag?: string;
	tooltip?: string;
	/** The title becomes a button that shows and hides the body. */
	collapsible?: ContentBlockHeaderCollapsibleProps;
}

export interface ContentBlockConfigProps {
	bodyClassName?: ClassValue;
	/** For a block whose body would be empty: the body element is not rendered at all. */
	withoutBody?: boolean;
	header?: ContentBlockHeaderProps;
}

export interface ContentBlockProps {
	className?: ClassValue;
	config: ContentBlockConfigProps;
	children?: ReactNode;
	headerChildren?: ReactNode;
	bodyRef?: Ref<HTMLDivElement>;
	headerRef?: Ref<HTMLDivElement>;
	flush?: boolean;
	testId?: string;
	rootDataAttributes?: Record<string, string>;
}

export const ContentBlock = ({
	className,
	config,
	children,
	headerChildren,
	bodyRef,
	headerRef,
	flush,
	testId = 'content-block',
	rootDataAttributes,
}: ContentBlockProps) => {
	const header = config.header;
	const hasHeader = !!header && Object.keys(header).length > 0;
	const TitleTag = (header?.titleTag || 'h6') as ElementType;
	const collapsible = header?.collapsible;
	const bodyId = useId();

	return (
		<div className={clsx('ui-content-block', className, flush && 'mb-0', 'flex flex-col')} data-testid={testId} {...rootDataAttributes}>
			{hasHeader && header && (
				<div ref={headerRef} className={clsx('ui-content-block-header flex items-baseline gap-2', header.className)} data-testid="content-block-header">
					<TitleTag className={clsx('mb-0 flex items-center font-bold', collapsible && 'relative flex-1')} data-testid="content-block-title">
						{collapsible ? (
							<Button
								variant="unstyled"
								className="ui-accordion-trigger py-0"
								aria-expanded={collapsible.expanded}
								aria-controls={collapsible.expanded ? bodyId : undefined}
								data-panel-open={collapsible.expanded ? '' : undefined}
								onClick={collapsible.onToggle}>
								{header.title}
								<Icon name="chevron-down" className="ui-accordion-chevron" />
							</Button>
						) : (
							header.title
						)}
						{/* Beside a collapsible header's trigger, since a button cannot hold another. */}
						{header.tooltip && (
							<TooltipButton
								tooltip={<LocaleHtml html={header.tooltip} />}
								label={i18n.t('common.help')}
								className={collapsible ? 'absolute right-6' : 'ml-2'}
							/>
						)}
					</TitleTag>
					{headerChildren}
				</div>
			)}
			{!config.withoutBody && collapsible?.expanded !== false && (
				<div
					id={collapsible && bodyId}
					ref={bodyRef}
					className={clsx('ui-content-block-body flex-col', config.bodyClassName)}
					data-testid="content-block-body">
					{children}
				</div>
			)}
		</div>
	);
};
