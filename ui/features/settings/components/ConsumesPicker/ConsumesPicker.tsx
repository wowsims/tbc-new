import { ConnectedIconEnumPicker } from '@features/inputs/components/ConnectedIconEnumPicker';
import { ConnectedIconPicker } from '@features/inputs/components/ConnectedIconPicker';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { IconRow } from '@ui-kit/IconRow';
import { useMemo } from 'react';

import { ConsumeRow } from './ConsumeRow';
import { type ConsumeConfig, consumeConfigs } from './utils';

export interface ConsumesPickerProps {
	// Potions, explosives, drums, pet consumables and the combat-only miscellany matter inside an
	// encounter; a gear planner never runs one and passes false.
	encounterConsumes?: boolean;
}

export interface ImbueRowProps {
	player: Player<any>;
	/** The main hand's and the off hand's pick. */
	imbues: [ConsumeConfig, ConsumeConfig];
	testId: string;
}

export const ImbueRow = ({ player, imbues, testId }: ImbueRowProps) => (
	<ConsumeRow name="imbue" configs={imbues}>
		<IconRow className="justify-end" data-testid={testId}>
			{imbues.map((config, i) => (
				<ConnectedIconEnumPicker key={i} modObject={player} config={config} />
			))}
		</IconRow>
	</ConsumeRow>
);

export const ConsumesPicker = ({ encounterConsumes = true }: ConsumesPickerProps) => {
	const player = usePlayer() as Player<any>;
	const configs = useMemo(() => consumeConfigs(player, Database.getSync()), [player]);

	return (
		<div className="grid gap-2 max-lg:grid-cols-3 max-md:grid-cols-1">
			{encounterConsumes && (
				<ConsumeRow name="potions" configs={[configs.offensivePotion, configs.defensivePotion, configs.resourcePotion, configs.conjured]}>
					<IconRow className="justify-end" data-testid="consumes-potions">
						<ConnectedIconEnumPicker modObject={player} config={configs.offensivePotion} />
						<ConnectedIconEnumPicker modObject={player} config={configs.defensivePotion} />
						<ConnectedIconEnumPicker modObject={player} config={configs.resourcePotion} />
						<ConnectedIconEnumPicker modObject={player} config={configs.conjured} />
					</IconRow>
				</ConsumeRow>
			)}
			<ConsumeRow name="elixirs" configs={[configs.flask, configs.battleElixir, configs.guardianElixir]}>
				<IconRow className="justify-end">
					<ConnectedIconEnumPicker modObject={player} config={configs.flask} testId="consumes-flasks" />
					<span className="flex w-6 items-center justify-center">{i18n.t('settings_tab.consumables.elixirs.separator')}</span>
					<div className="empty:hidden" data-testid="consumes-battle-elixirs">
						<ConnectedIconEnumPicker modObject={player} config={configs.battleElixir} />
					</div>
					<div className="empty:hidden" data-testid="consumes-guardian-elixirs">
						<ConnectedIconEnumPicker modObject={player} config={configs.guardianElixir} />
					</div>
				</IconRow>
			</ConsumeRow>
			<ConsumeRow name="food" configs={[configs.food]}>
				<IconRow className="justify-end" data-testid="consumes-food">
					<ConnectedIconEnumPicker modObject={player} config={configs.food} />
				</IconRow>
			</ConsumeRow>
			{encounterConsumes && (
				<ConsumeRow name="engineering" configs={[configs.explosive, ConsumablesInputs.GoblinSapper, ConsumablesInputs.SuperSapper]}>
					<IconRow className="justify-end" data-testid="consumes-engi">
						<ConnectedIconEnumPicker modObject={player} config={configs.explosive} />
						<ConnectedIconPicker modObject={player} config={ConsumablesInputs.GoblinSapper} />
						<ConnectedIconPicker modObject={player} config={ConsumablesInputs.SuperSapper} />
					</IconRow>
				</ConsumeRow>
			)}
			<ImbueRow player={player} imbues={[configs.mhImbue, configs.ohImbue]} testId="consumes-imbue" />
			{/* Hidden rather than left out in a gear planner: the mounted picker zeroes a drums selection the
			    player can no longer make, and restores it if Leatherworking comes back. */}
			<ConsumeRow name="drums" configs={[configs.drums]} hidden={!encounterConsumes}>
				<IconRow className="justify-end" data-testid="consumes-drums">
					<ConnectedIconEnumPicker modObject={player} config={configs.drums} />
				</IconRow>
			</ConsumeRow>
			<ConsumeRow
				name="scrolls"
				configs={[
					ConsumablesInputs.ScrollAgi,
					ConsumablesInputs.ScrollStr,
					ConsumablesInputs.ScrollInt,
					ConsumablesInputs.ScrollSpi,
					ConsumablesInputs.ScrollArm,
				]}>
				<IconRow className="justify-end" data-testid="consumes-scrolls">
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.ScrollAgi} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.ScrollStr} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.ScrollInt} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.ScrollSpi} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.ScrollArm} />
				</IconRow>
			</ConsumeRow>
			{encounterConsumes && (
				<ConsumeRow name="miscellaneous" configs={[ConsumablesInputs.Bloodthistle, ConsumablesInputs.BoglingRoot]}>
					<IconRow className="justify-end" data-testid="consumes-misc">
						<ConnectedIconPicker modObject={player} config={ConsumablesInputs.Bloodthistle} />
						<ConnectedIconPicker modObject={player} config={ConsumablesInputs.BoglingRoot} />
					</IconRow>
				</ConsumeRow>
			)}
			<ConsumeRow name="pet" configs={[configs.petFood, ConsumablesInputs.PetScrollAgi, ConsumablesInputs.PetScrollStr]} hidden={!encounterConsumes}>
				<IconRow className="justify-end" data-testid="consumes-pet">
					<ConnectedIconEnumPicker modObject={player} config={configs.petFood} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.PetScrollAgi} />
					<ConnectedIconPicker modObject={player} config={ConsumablesInputs.PetScrollStr} />
				</IconRow>
			</ConsumeRow>
		</div>
	);
};
