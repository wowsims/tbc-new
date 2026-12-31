import { Encounter as EncounterProto, Stat, Target as TargetProto } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateMobType, translateStat, translateTankIndex } from '@i18n/localization';
import { useSim } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { formatToNumber, formatToPercent } from '@sim/utils/format';
import { InfoCard } from '@ui-kit/InfoCard';
import { Pill } from '@ui-kit/Pill';
import { SegmentBar, type SegmentBarSegment } from '@ui-kit/SegmentBar';
import { Table, TableCell, TableHeaderCell, TableRow } from '@ui-kit/Table';
import { Fragment, type ReactNode } from 'react';

import { axisTicks, executeWindows, fightClock, targetInputsText } from '../../model/encounter_card';
import { TARGET_FLAGS } from '../../model/target_flags';

export interface EncounterCardProps {
	name: string;
	/** The header badge. The current encounter is neither and shows none. */
	source?: 'preset' | 'saved';
	encounter: EncounterProto;
	/** Swing and Damage columns, which only matter to a tank. */
	showAttacks?: boolean;
}

interface Column {
	label: string;
	className: string;
	cell: (target: TargetProto) => ReactNode;
}

const card = (key: string, options: Record<string, unknown> = {}) => i18n.t(`settings_tab.encounter.card.${key}`, options);
const wholeNumber = (value: number) => formatToNumber(value, { maximumFractionDigits: 0, useGrouping: false });
const NUMBER = 'text-right whitespace-nowrap';

const columns = (showAttacks: boolean): Array<Column> => [
	{
		label: i18n.t('settings_tab.encounter.target'),
		className: 'w-full text-left',
		cell: target => (
			<>
				<span className="font-semibold">{target.name}</span>
				{target.tankIndex >= 0 && (
					<Pill size="xs" rounded="xs" className="ml-2 align-baseline text-2xs whitespace-nowrap">
						{translateTankIndex(target.tankIndex)}
					</Pill>
				)}
			</>
		),
	},
	{ label: i18n.t('settings_tab.encounter.level'), className: NUMBER, cell: target => target.level },
	{ label: translateStat(Stat.StatArmor), className: NUMBER, cell: target => wholeNumber(target.stats[Stat.StatArmor] ?? 0) },
	...(showAttacks
		? [
				{ label: card('swing'), className: NUMBER, cell: (target: TargetProto) => card('seconds', { seconds: target.swingSpeed.toFixed(1) }) },
				{ label: card('damage'), className: NUMBER, cell: (target: TargetProto) => wholeNumber(target.minBaseDamage) },
			]
		: []),
];

export const EncounterCard = ({ name, source, encounter, showAttacks = false }: EncounterCardProps) => {
	const { duration, targets } = encounter;
	const mobTypes = [...new Set(targets.map(target => target.mobType))];
	const flags = TARGET_FLAGS.filter(flag => targets.some(flag.get));
	const { below20, below35, window20, window35 } = executeWindows(encounter.executeProportion20, encounter.executeProportion35);
	const segments: Array<SegmentBarSegment> = [
		...(window35 ? [{ ...window35, tone: 'warning' as const, label: formatToPercent(below35) }] : []),
		...(window20 ? [{ ...window20, tone: 'danger' as const, label: formatToPercent(below20) }] : []),
	];
	const ticks = axisTicks(duration).map(({ time, left }) => ({ left, label: fightClock(time) }));
	const tableColumns = columns(showAttacks);

	return (
		<InfoCard testId="encounter-card">
			<InfoCard.Header
				title={name}
				badge={
					source && (
						<Pill size="xs" rounded="xs" testId="encounter-card-source">
							{card(source)}
						</Pill>
					)
				}
			/>
			<InfoCard.Section rule={false}>
				<SegmentBar
					summary={
						<>
							<span className="text-xs font-semibold text-foreground">{fightClock(duration)}</span>{' '}
							{card('variation', { seconds: encounter.durationVariation })}
						</>
					}
					segments={segments}
					ticks={ticks}
				/>
			</InfoCard.Section>
			{targets.length > 0 && (
				<InfoCard.Section dense>
					<Table size="xs" variant="muted" dense className="tabular-nums">
						<thead>
							<TableRow>
								{tableColumns.map(column => (
									<TableHeaderCell key={column.label} className={['align-baseline', column.className]}>
										{column.label}
									</TableHeaderCell>
								))}
							</TableRow>
						</thead>
						<tbody>
							{targets.map((target, index) => {
								const inputs = targetInputsText(target);
								return (
									<Fragment key={index}>
										<TableRow>
											{tableColumns.map(column => (
												<TableCell key={column.label} className={['align-baseline', column.className]}>
													{column.cell(target)}
												</TableCell>
											))}
										</TableRow>
										{inputs && (
											<TableRow className="border-t-0">
												<TableCell colSpan={tableColumns.length} className="pt-0 text-2xs text-muted">
													{inputs}
												</TableCell>
											</TableRow>
										)}
									</Fragment>
								);
							})}
						</tbody>
					</Table>
				</InfoCard.Section>
			)}
			<InfoCard.Section className="flex flex-wrap gap-2">
				{mobTypes.map(mobType => (
					<Pill key={mobType} size="xs" rounded="xs">
						<span className="font-normal text-muted">{card('mob_type')}</span>
						{translateMobType(mobType)}
					</Pill>
				))}
				{flags.map(({ key }) => (
					<Pill key={key} size="xs" rounded="xs">
						{card(`flags.${key}`)}
					</Pill>
				))}
			</InfoCard.Section>
		</InfoCard>
	);
};

interface ConnectedEncounterCardProps extends Pick<EncounterCardProps, 'name' | 'encounter'> {
	/** A preset's card or a saved encounter's. Left out for the current encounter, whose card has no badge. */
	preset?: boolean;
}

export const ConnectedEncounterCard = ({ name, preset, encounter }: ConnectedEncounterCardProps) => {
	const sim = useSim();
	const { threat } = useDisplayMetrics(sim);
	const source = preset === undefined ? undefined : preset ? 'preset' : 'saved';
	return <EncounterCard name={name} source={source} encounter={encounter} showAttacks={threat} />;
};
