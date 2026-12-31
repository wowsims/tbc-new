import { useEffect, useMemo, useState } from 'react';

import { createToastManager } from './manager';
import { ToastArea } from './ToastArea';
import type { ToastOptions } from './types';

export interface InlineToastProps extends Omit<ToastOptions, 'autohide' | 'delay' | 'className'> {
	/** On the area, which renders in flow where the caller places it. */
	className?: string;
	testId?: string;
}

/**
 * One toast held in flow until it is closed or unmounts, in an area of its own. It shows the options it mounted with,
 * so a caller keys it by its content to show another.
 */
export const InlineToast = ({ className, testId, ...options }: InlineToastProps) => {
	const manager = useMemo(createToastManager, []);
	const [toast] = useState(options);
	// The toast goes in once the area is mounted and subscribed, as one added earlier is dropped.
	// `onClose` reports a close by the user, so the close at unmount stays silent.
	useEffect(() => {
		let mounted = true;
		manager.add({ ...toast, autohide: false, onClose: () => mounted && toast.onClose?.() });
		return () => {
			mounted = false;
			manager.close();
		};
	}, [manager, toast]);
	return <ToastArea manager={manager} inline className={className} testId={testId} />;
};
