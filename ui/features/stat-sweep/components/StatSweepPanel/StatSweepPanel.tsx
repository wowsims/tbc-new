import i18n from '@i18n/config';
import type { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import { subscribeStatSweepChange } from '@sim/state/subscriptions';
import { Button } from '@ui-kit/Button';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { NumberPicker } from '@ui-kit/NumberPicker';
import type { ReactNode } from 'react';

export interface StatSweepPanelProps {
	/** Range and step are read from and written to it. */
	settings: StatSweepSettings;
	/** Keyed by `UnitStat.getKey()`. */
	statOptions: ReadonlyArray<{ value: string; label: string }>;
	stats: ReadonlyArray<string>;
	onStatsChange: (stats: string[]) => void;
	/** A line for each picked stat that runs at a larger step than the one entered. */
	stepNotes: ReadonlyArray<string>;
	precision: ReactNode;
	chart: ReactNode;
	history: ReactNode;
	running: boolean;
}

const t = (key: string) => i18n.t(`sidebar.buttons.stat_sweep.${key}`);

const pointsField = (id: string, label: string, field: 'range' | 'step') => ({
	id,
	label,
	float: true,
	positive: true,
	showZeroes: false,
	storeSubscribe: subscribeStatSweepChange,
	getValue: (subject: StatSweepSettings) => subject.values[field],
	setValue: (subject: StatSweepSettings, value: number) => subject.set({ [field]: value }),
});

export const StatSweepPanel = ({ settings, statOptions, stats, onStatsChange, stepNotes, precision, chart, history, running }: StatSweepPanelProps) => (
	<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
		<div className="flex min-w-0 flex-col gap-4">
			<fieldset className="flex flex-col gap-2" disabled={running}>
				<span className="font-bold">{t('stats.label')}</span>
				<div className="flex flex-wrap gap-1" role="group" aria-label={t('stats.label')} data-testid="stat-sweep-stats">
					{statOptions.map(({ value, label }) => {
						const picked = stats.includes(value);
						return (
							<Button
								key={value}
								size="sm"
								variant={picked ? 'primary' : 'outline-primary'}
								aria-pressed={picked}
								onClick={() => onStatsChange(picked ? stats.filter(stat => stat !== value) : [...stats, value])}>
								{label}
							</Button>
						);
					})}
				</div>
				<div className="flex flex-wrap items-start gap-4">
					<NumberPicker modObject={settings} testId="stat-sweep-range" config={pointsField('stat-sweep-range', t('range'), 'range')} />
					<NumberPicker modObject={settings} testId="stat-sweep-step" config={pointsField('stat-sweep-step', t('step'), 'step')} />
				</div>
				{stepNotes.map(note => (
					<p key={note} className="mb-0 text-sm text-muted" data-testid="stat-sweep-step-note">
						{note}
					</p>
				))}
			</fieldset>
			{chart}
		</div>
		<div className="flex flex-col gap-4">
			<ContentBlock config={{ header: { title: t('settings') } }}>{precision}</ContentBlock>
			{history}
		</div>
	</div>
);
