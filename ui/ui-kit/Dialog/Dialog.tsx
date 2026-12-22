import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import { Icon } from '@ui-kit/Icon';
import clsx from 'clsx';
import { createContext, type KeyboardEventHandler, type ReactNode, type RefObject, use } from 'react';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

// True inside a dialog's popup, so a dialog opened from it is elevated without being told.
const DialogNestedContext = createContext(false);

export interface DialogProps {
	open: boolean;
	/** Not called for a close the user is not allowed to make — see `preventClose`. */
	onOpenChange: (open: boolean) => void;
	/** The element focused on open. Without it Base UI focuses the first tabbable element, the close button. */
	initialFocus?: RefObject<HTMLElement | null>;
	/** The element focused on close, or its first tabbable child. Without it Base UI focuses what held focus before the dialog opened. */
	finalFocus?: RefObject<HTMLElement | null>;
	className?: string;
	size?: DialogSize;
	maxWidthClassName?: string;
	title?: ReactNode;
	headerFlush?: boolean;
	/** Content beside the title, inside the header bar. */
	headerChildren?: ReactNode;
	footer?: ReactNode;
	/** Cap the popup at the viewport height and scroll the body, instead of scrolling the viewport. */
	scrollContents?: boolean;
	/** Removes the close button, the backdrop press and the Escape key. */
	preventClose?: boolean;
	/** A backdrop press leaves the dialog open. The close button and the Escape key still close it. */
	disableBackdropClose?: boolean;
	/** Keep the dialog in the DOM while closed. */
	keepMounted?: boolean;
	/**
	 * For a dialog opened from a popover or a drawer, so its backdrop renders over what opened it. A dialog opened from
	 * another dialog is raised without it. A popover opened inside an elevated dialog renders under it.
	 */
	elevated?: boolean;
	verticalAlign?: 'top' | 'center';
	bodyClassName?: string;
	closeClassName?: string;
	/** On the popup, which is where Base UI stops keydown propagation — a listener above it never sees a key. */
	onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
	children?: ReactNode;
	testId?: string;
}

export const Dialog = ({
	open,
	onOpenChange,
	initialFocus,
	finalFocus,
	className,
	size = 'lg',
	maxWidthClassName,
	title,
	headerFlush = false,
	headerChildren,
	footer,
	scrollContents = false,
	preventClose = false,
	disableBackdropClose = false,
	keepMounted = false,
	elevated = false,
	verticalAlign = 'top',
	bodyClassName,
	closeClassName,
	onKeyDown,
	children,
	testId,
}: DialogProps) => {
	const portalContainer = usePortalContainer();
	const raised = elevated || use(DialogNestedContext);
	return (
		<BaseDialog.Root
			open={open}
			disablePointerDismissal={disableBackdropClose}
			onOpenChange={(nextOpen, details) => {
				if (!nextOpen && preventClose) {
					details.cancel();
					return;
				}
				onOpenChange(nextOpen);
			}}>
			{/* Out of any Field the dialog opens from, so its controls take no size from that field. */}
			<FieldContext.Provider value={null}>
				{/* Named, because with a `container` the portal renders a wrapper element of its own. */}
				<BaseDialog.Portal data-testid="sim-dialog-portal" container={portalContainer ?? undefined} keepMounted={keepMounted}>
					{/* Base UI renders no backdrop for a nested dialog (`enabled: forceRender || !nested`), so an elevated one has to ask for its own. */}
					<BaseDialog.Backdrop className="ui-dialog-backdrop" data-testid="sim-dialog-backdrop" data-elevated={raised} forceRender={raised} />
					<BaseDialog.Viewport className="ui-dialog-viewport" data-testid="sim-dialog-viewport" data-elevated={raised}>
						<BaseDialog.Popup
							className={clsx(
								'ui-dialog',
								maxWidthClassName,
								scrollContents && 'ui-dialog-scroll',
								verticalAlign === 'center' ? 'ui-dialog-centered' : 'ui-dialog-top',
								className,
							)}
							initialFocus={initialFocus}
							finalFocus={finalFocus}
							data-testid={testId ?? 'sim-dialog-popup'}
							data-size={size}
							onKeyDown={onKeyDown}>
							<DialogNestedContext value>
								{(title != null || headerChildren != null || !preventClose) && (
									<div
										className={clsx('flex shrink-0 items-start', 'ui-dialog-header', headerFlush && 'ui-dialog-header-flush')}
										data-testid="sim-dialog-header"
										data-bare={false}>
										{title != null && (
											<BaseDialog.Title className="ui-dialog-title" data-testid="sim-dialog-title">
												{title}
											</BaseDialog.Title>
										)}
										{headerChildren}
										{!preventClose && (
											<BaseDialog.Close
												render={
													<Button iconOnly aria-label={i18n.t('common.close')} className={clsx('ui-dialog-close', closeClassName)} />
												}
												data-testid="sim-dialog-close">
												<Icon name="xmark" size="2xl" />
											</BaseDialog.Close>
										)}
									</div>
								)}
								<div className={clsx('ui-dialog-body', scrollContents && 'overflow-auto', bodyClassName)} data-testid="sim-dialog-body">
									{children}
								</div>
								{footer != null && (
									<div className="ui-dialog-footer" data-testid="sim-dialog-footer">
										{footer}
									</div>
								)}
							</DialogNestedContext>
						</BaseDialog.Popup>
					</BaseDialog.Viewport>
				</BaseDialog.Portal>
			</FieldContext.Provider>
		</BaseDialog.Root>
	);
};
