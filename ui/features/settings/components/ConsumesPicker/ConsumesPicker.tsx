import { ConnectedIconEnumPicker } from '@features/inputs/components/ConnectedIconEnumPicker';
import { ConnectedIconPicker } from '@features/inputs/components/ConnectedIconPicker';
import type { ConsumableStatOption } from '@features/settings/model/consumables';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import type { Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { IconRow } from '@ui-kit/IconRow';
import { useMemo } from 'react';

import { ConsumeRow } from './ConsumeRow';
import { consumeConfigs } from './utils';

export interface ConsumesPickerProps {
	consumableStats: ReadonlyArray<Stat>;
	conjuredOptions: ReadonlyArray<ConsumableStatOption<number>>;
	explosiveOptions: ReadonlyArray<ConsumableStatOption<number>>;
	imbueMHOptions: ReadonlyArray<ConsumableStatOption<number>>;
	imbueOHOptions: ReadonlyArray<ConsumableStatOption<number>>;
	drumsOptions: ReadonlyArray<ConsumableStatOption<number>>;
	// Potions, explosives, drums, pet consumables and the combat-only miscellany matter inside an
	// encounter; a gear planner never runs one and passes false.
	encounterConsumes?: boolean;
}

export const ConsumesPicker = ({
	consumableStats,
	conjuredOptions,
	explosiveOptions,
	imbueMHOptions,
	imbueOHOptions,
	drumsOptions,
	encounterConsumes = true,
}: ConsumesPickerProps) => {
	const player = usePlayer() as Player<any>;
	const configs = useMemo(
		() => consumeConfigs(player, Database.getSync(), consumableStats, conjuredOptions, explosiveOptions, imbueMHOptions, imbueOHOptions, drumsOptions),
		[player, consumableStats, conjuredOptions, explosiveOptions, imbueMHOptions, imbueOHOptions, drumsOptions],
	);

	return (
		<div className="grid gap-3 max-lg:grid-cols-3 max-md:grid-cols-1">
			{encounterConsumes && (
				<ConsumeRow name="potions" configs={[configs.potion, configs.conjured]}>
					<IconRow className="justify-end" data-testid="consumes-potions">
						<ConnectedIconEnumPicker modObject={player} config={configs.potion} />
						<ConnectedIconEnumPicker modObject={player} config={configs.conjured} />
					</IconRow>
				</ConsumeRow>
			)}
			<ConsumeRow name="elixirs" configs={[configs.flask, configs.battleElixir, configs.guardianElixir]}>
				<IconRow className="justify-end">
					<div data-testid="consumes-flasks">
						<ConnectedIconEnumPicker modObject={player} config={configs.flask} />
					</div>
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
			<ConsumeRow name="imbue" configs={[configs.mhImbue, ...(player.getPlayerSpec().canDualWield ? [configs.ohImbue] : [])]}>
				<IconRow className="justify-end" data-testid="consumes-imbue">
					<ConnectedIconEnumPicker modObject={player} config={configs.mhImbue} />
					{/* Vanilla gated the off-hand imbue on the five dual-wield specs. The picker's own
					    `showWhen` is not a substitute: it tests `offHand?.item.weaponSpeed !== undefined`,
					    and `weapon_speed` is a non-optional proto3 double, so it reads 0 rather than
					    undefined for a shield or an off-hand frill and the gate never closes. */}
					{player.getPlayerSpec().canDualWield && <ConnectedIconEnumPicker modObject={player} config={configs.ohImbue} />}
				</IconRow>
			</ConsumeRow>
			{/* Never unmounted, the way vanilla's drums row was: the picker has to stay mounted while
			    it is hidden so that it zeroes a drums selection the player can no longer make, and restores
			    it if Leatherworking comes back. A gear planner hides the row for good. */}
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
				<ConsumeRow name="miscellaneous" configs={[ConsumablesInputs.NightmareSeed, ConsumablesInputs.Bloodthistle, ConsumablesInputs.BoglingRoot]}>
					<IconRow className="justify-end" data-testid="consumes-misc">
						<ConnectedIconPicker modObject={player} config={ConsumablesInputs.NightmareSeed} />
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
