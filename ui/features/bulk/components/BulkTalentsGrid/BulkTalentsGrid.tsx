import { parseTalentsString, totalPointsSpent, treePointTotal } from '@features/talents/model/talents_string';
import i18n from '@i18n/config';
import { ActionId } from '@sim/proto/action_id';
import type { TalentConfig, TalentsConfig } from '@sim/talents/config';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { useMemo } from 'react';

export interface BulkTalentsGridProps {
	config: TalentsConfig<any>;
	talentsString: string;
}

// Each rank is its own spell, so the icon follows the points, as in the talent picker.
const TalentCell = ({ talent, points }: { talent: TalentConfig<any>; points: number }) => {
	const { iconUrl } = useActionId(ActionId.fromSpellId(talent.spellIds[points - 1]));
	return (
		<li data-testid="bulk-talents-grid-talent">
			<div
				className="ui-talent-picker-root m-0 cursor-default"
				data-points={String(points)}
				data-full={String(points >= talent.maxPoints)}
				style={{ backgroundImage: iconUrl ? `url('${iconUrl}')` : undefined }}>
				<span className="sr-only">{talent.fancyName}</span>
				<span className="ui-talent-picker-points">
					{points}/{talent.maxPoints}
				</span>
			</div>
		</li>
	);
};

/** The grid as text, for a description: a sentence per tree with its points and each talent it takes. */
export const bulkTalentsText = ({ config, talentsString }: BulkTalentsGridProps): string => {
	const points = parseTalentsString(config, talentsString);
	if (totalPointsSpent(points) === 0) return i18n.t('bulk_tab.settings.talents.no_points');
	return config
		.flatMap((tree, treeIdx) => {
			const spent = treePointTotal(points, treeIdx);
			if (spent === 0) return [];
			const talents = tree.talents.flatMap((talent, talentIdx) =>
				points[treeIdx][talentIdx] > 0 ? [`${talent.fancyName} ${points[treeIdx][talentIdx]}/${talent.maxPoints}`] : [],
			);
			return [`${tree.name} ${spent}: ${talents.join(', ')}.`];
		})
		.join(' ');
};

export const BulkTalentsGrid = ({ config, talentsString }: BulkTalentsGridProps) => {
	const points = useMemo(() => parseTalentsString(config, talentsString), [config, talentsString]);

	if (totalPointsSpent(points) === 0) return <span>{i18n.t('bulk_tab.settings.talents.no_points')}</span>;

	return (
		<div className="flex flex-col gap-4 text-left" data-testid="bulk-talents-grid">
			{config.map(
				(tree, treeIdx) =>
					treePointTotal(points, treeIdx) > 0 && (
						<div key={tree.name} className="flex flex-col gap-1" data-testid="bulk-talents-grid-tree">
							<div className="flex gap-2 text-sm font-bold">
								<span>{tree.name}</span>
								<span>{treePointTotal(points, treeIdx)}</span>
							</div>
							<ul className="m-0 flex list-none flex-wrap gap-2 p-0">
								{tree.talents.map((talent, talentIdx) =>
									points[treeIdx][talentIdx] > 0 ? <TalentCell key={talentIdx} talent={talent} points={points[treeIdx][talentIdx]} /> : null,
								)}
							</ul>
						</div>
					),
			)}
		</div>
	);
};
