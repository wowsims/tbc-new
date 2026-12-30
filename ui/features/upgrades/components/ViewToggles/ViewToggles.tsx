import { Popover as BasePopover } from '@base-ui/react/popover';
import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Icon } from '@ui-kit/Icon';
import { Popover } from '@ui-kit/Popover';
import { useId } from 'react';

import { hasTouch } from '../../../../shared/pointer';
import { offeredSourceKeys, type ViewToggleState } from '../../model/results_view';
import { ViewSourcesButton, type ViewSourcesButtonProps } from '../ViewSources';

interface ViewToggleProps {
	testId: string;
	label: string;
	tooltip: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
}

const ViewToggle = ({ testId, label, tooltip, checked, onChange }: ViewToggleProps) => {
	const id = useId();
	const touch = hasTouch();
	return (
		<div data-testid={testId} className={touch ? 'flex items-center gap-1' : undefined}>
			<BooleanPicker modObject={null} config={{ id, label, labelTooltip: tooltip, layout: 'inline', value: checked, onChange }} />
			{touch && (
				<Popover
					trigger={<Icon name="circle-question" style="regular" />}
					triggerClassName="-m-1.5 p-1.5 text-inherit focus-visible:focus-ring"
					triggerTestId="upgrades-view-mark"
					triggerProps={{ 'aria-label': i18n.t('upgrades_tab.view.mark_label', { ns: 'upgrades', option: label }) }}
					maxWidth="max-w-tooltip max-xl:max-w-tooltip-lg max-md:max-w-tooltip-sm"
					testId="upgrades-view-mark-popover">
					<BasePopover.Title className="sr-only">{label}</BasePopover.Title>
					{tooltip}
				</Popover>
			)}
		</div>
	);
};

export interface ViewTogglesProps {
	offered: ViewToggleState;
	toggles: ViewToggleState;
	rankedPhase: number;
	bisTagPhase?: number;
	onChange: (toggle: keyof ViewToggleState, on: boolean) => void;
	sources: ViewSourcesButtonProps;
}

export const ViewToggles = ({ offered, toggles, rankedPhase, bisTagPhase, onChange, sources }: ViewTogglesProps) => {
	const offersSources = offeredSourceKeys(sources.options).length > 0;
	const tagsFromOlderPhase = bisTagPhase !== undefined && bisTagPhase < rankedPhase;
	const offersControls = offered.withSetPotential || offered.onlyBis || offersSources;
	const marksViewOptions = hasTouch() && (offered.withSetPotential || offered.onlyBis);
	if (!offersControls && !tagsFromOlderPhase) return null;
	return (
		<>
			{marksViewOptions && (
				<p className="mb-2 text-muted" data-testid="upgrades-tap-hint">
					{i18n.t('upgrades_tab.view.tap_hint', { ns: 'upgrades' })}
				</p>
			)}
			{offersControls && (
				<fieldset className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1" data-testid="upgrades-view-toggles">
					<legend className="float-left mr-6 mb-0 text-sm font-bold">{i18n.t('upgrades_tab.view.title', { ns: 'upgrades' })}</legend>
					<div className="flex flex-wrap items-center gap-x-6 gap-y-1">
						{offered.withSetPotential && (
							<ViewToggle
								testId="upgrades-view-set-potential"
								label={i18n.t('upgrades_tab.view.set_potential', { ns: 'upgrades' })}
								tooltip={i18n.t('upgrades_tab.view.set_potential_tooltip', { ns: 'upgrades' })}
								checked={toggles.withSetPotential}
								onChange={on => onChange('withSetPotential', on)}
							/>
						)}
						{offered.onlyBis && (
							<ViewToggle
								testId="upgrades-view-only-bis"
								label={i18n.t('upgrades_tab.view.only_bis', { ns: 'upgrades' })}
								tooltip={i18n.t('upgrades_tab.view.only_bis_tooltip', {
									ns: 'upgrades',
									phase: i18n.t(`common.phases.${bisTagPhase ?? rankedPhase}`),
								})}
								checked={toggles.onlyBis}
								onChange={on => onChange('onlyBis', on)}
							/>
						)}
						{offersSources && <ViewSourcesButton {...sources} />}
					</div>
				</fieldset>
			)}
			{tagsFromOlderPhase && (
				<p className="mb-3 text-sm" data-testid="upgrades-bis-phase-notice">
					{i18n.t('upgrades_tab.view.bis_phase_notice', {
						ns: 'upgrades',
						tagsPhase: i18n.t(`common.phases.${bisTagPhase}`),
						rankedPhase: i18n.t(`common.phases.${rankedPhase}`),
					})}
				</p>
			)}
		</>
	);
};
