import { watchPhaseChanges } from '@features/upgrades/model/phase_changes';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { Spinner } from '@ui-kit/Spinner';
import { Component, lazy, type ReactNode, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';

const UpgradesTabBodyInner = lazy(() => import('@features/upgrades/components/UpgradesTab').then(module => ({ default: module.UpgradesTabBodyInner })));

class LoadFailedBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	render() {
		if (!this.state.failed) return this.props.children;
		return (
			<p className="mt-6 text-center text-danger" role="alert" data-testid="upgrades-tab-load-failed">
				{i18n.t('load_failed', { ns: 'upgrades' })}
			</p>
		);
	}
}

export const UpgradesTabBody = () => {
	const host = useSimHost();
	const probe = useRef<HTMLDivElement>(null);
	const [opened, setOpened] = useState(false);

	useEffect(() => watchPhaseChanges(host), [host]);

	useLayoutEffect(() => {
		if (opened) return;
		const panel = probe.current?.closest('[role="tabpanel"]');
		if (!panel) {
			setOpened(true);
			return;
		}
		const check = () => {
			if (!panel.hasAttribute('hidden')) setOpened(true);
		};
		check();
		const observer = new MutationObserver(check);
		observer.observe(panel, { attributes: true, attributeFilter: ['hidden', 'data-hidden'] });
		return () => observer.disconnect();
	}, [opened]);

	if (!opened) return <div ref={probe} hidden />;
	return (
		<LoadFailedBoundary>
			<Suspense fallback={<Spinner size="sm" className="mx-auto mt-6" />}>
				<UpgradesTabBodyInner />
			</Suspense>
		</LoadFailedBoundary>
	);
};
