import { ConnectedIconEnumPicker } from '@features/inputs/components/ConnectedIconEnumPicker';
import { ConnectedIconPicker } from '@features/inputs/components/ConnectedIconPicker';
import { type ConsumeToggle, PetScrollAgi, PetScrollStr } from '@features/settings/model/consumables';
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

const Toggles = ({ player, toggles }: { player: Player<any>; toggles: ReadonlyArray<ConsumeToggle> }) =>
	toggles.map(toggle => <ConnectedIconPicker key={toggle.consumable.id} modObject={player} config={toggle} />);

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
				<ConsumeRow name="engineering" configs={[configs.explosive, ...configs.explosiveExtras]}>
					<IconRow className="justify-end" data-testid="consumes-engi">
						<ConnectedIconEnumPicker modObject={player} config={configs.explosive} />
						<Toggles player={player} toggles={configs.explosiveExtras} />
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
			<ConsumeRow name="scrolls" configs={configs.scrolls}>
				<IconRow className="justify-end" data-testid="consumes-scrolls">
					<Toggles player={player} toggles={configs.scrolls} />
				</IconRow>
			</ConsumeRow>
			{encounterConsumes && (
				<ConsumeRow name="miscellaneous" configs={configs.miscellaneous}>
					<IconRow className="justify-end" data-testid="consumes-misc">
						<Toggles player={player} toggles={configs.miscellaneous} />
					</IconRow>
				</ConsumeRow>
			)}
			<ConsumeRow name="pet" configs={[configs.petFood, PetScrollAgi, PetScrollStr]} hidden={!encounterConsumes}>
				<IconRow className="justify-end" data-testid="consumes-pet">
					<ConnectedIconEnumPicker modObject={player} config={configs.petFood} />
					<ConnectedIconPicker modObject={player} config={PetScrollAgi} />
					<ConnectedIconPicker modObject={player} config={PetScrollStr} />
				</IconRow>
			</ConsumeRow>
		</div>
	);
};
