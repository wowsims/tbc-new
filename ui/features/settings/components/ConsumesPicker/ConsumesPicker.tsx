import { iconEnumPickerShown, iconPickerShown, inputPicked, offeredIconEnumValues } from '@features/inputs/icon_input_values';
import { CONSUMABLE_PICKER_FIELDS, type ConsumeToggle, coverOf } from '@features/settings/model/consumables';
import { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateSlotName } from '@i18n/localization';
import { usePlayer, useSim } from '@sim/context/SimHostContext';
import { useActionIds } from '@sim/hooks/useActionIds';
import { useRedrawOn } from '@sim/hooks/useRedrawOn';
import { useSimStore } from '@sim/hooks/useSimStore';
import { type StoreField, useStoreField } from '@sim/hooks/useStoreField';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { CONSUMABLE_ORDER_FIELDS, consumableOrderOf, orderedByEp } from '@sim/settings/consumables';
import { FieldSection } from '@ui-kit/FieldSection';
import { Switch } from '@ui-kit/Switch';
import { type ReactNode, useMemo } from 'react';

import { ChoiceRow } from '../OptionRows/ChoiceRow';
import { AddSlot, OptionGrid, OptionName, statDetail } from '../OptionRows/OptionRow';
import { ToggleRow } from '../OptionRows/ToggleRow';
import { type ConsumeConfig, consumeConfigs } from './utils';

export interface ConsumesPickerProps {
	// Potions, explosives, drums, pet consumables and the combat-only miscellany matter inside an
	// encounter. A gear planner never runs one and passes false.
	encounterConsumes?: boolean;
}

// What the rows read: the pickers' fields, and the raid buffs that cover a scroll.
const SECTION_FIELDS: ReadonlyArray<StoreField> = [...CONSUMABLE_PICKER_FIELDS, 'raid:buffs'];

type Row =
	// `note` is a line under the open list. `scroll`: a raid buff can cover the slot.
	| { kind: 'choice'; config: ConsumeConfig; label?: string; note?: string; scroll?: boolean }
	// `listed`: offered from the section's add list while it is off, so the row shows only while it is on. The only one a
	// section offers is a plain on/off row.
	| { kind: 'toggle'; config: ConsumeToggle; listed?: boolean }
	| { kind: 'add-toggle'; toggles: ReadonlyArray<ConsumeToggle> };

// Whether a row offers anything. An add row lists only what the section's other rows offer, so those answer for it.
const offers = (row: Row, player: Player<any>): boolean => {
	switch (row.kind) {
		case 'choice':
			return iconEnumPickerShown(row.config, player);
		case 'toggle':
			return iconPickerShown(row.config, player);
		case 'add-toggle':
			return false;
	}
};

const coveredBy = (player: Player<any>, config: ConsumeConfig): string | undefined => {
	const name = coverOf(
		player,
		offeredIconEnumValues(config, player).map(({ value }) => value),
	);
	return name && i18n.t('settings_tab.consumables.covered_by', { name });
};

/** One list of a section's on/off consumables that are off. A pick turns it on, and its own row then shows it. */
const AddToggleField = ({ player, toggles }: { player: Player<any>; toggles: ReadonlyArray<ConsumeToggle> }) => {
	useRedrawOn(CONSUMABLE_PICKER_FIELDS);
	const offered = toggles.filter(config => !inputPicked(config, player) && iconPickerShown(config, player));
	const where = consumableOrderOf(player);
	const icons = useActionIds(offered.map(config => config.actionId));
	if (!offered.length) return null;
	return (
		<AddSlot
			label={i18n.t('settings_tab.consumables.add_consumable')}
			options={offered.map((config, index) => ({
				label: <OptionName name={icons[index]?.name ?? ''} detail={() => statDetail(config.consumable.id, where)} />,
				icon: icons[index],
				href: icons[index]?.href,
			}))}
			onAdd={index => offered[index].setValue(player, true)}
		/>
	);
};

interface SectionProps {
	title: string;
	rows: ReadonlyArray<Row>;
	/** Hides the section whatever its rows offer. */
	hidden?: boolean;
	after?: ReactNode;
}

/**
 * A heading over the section's slots and then its on/off consumables, each in a grid. The section hides while none of its
 * rows offers anything; the rows stay mounted, as they zero a hidden pick.
 */
const Section = ({ title, rows, hidden = false, after }: SectionProps) => {
	const player = usePlayer() as Player<any>;
	// Read in the render body, as the EP order moves the rows without a notification of these fields.
	useRedrawOn(SECTION_FIELDS);
	// The encounter's target, which decides the stats a consumable gives only against some.
	const where = useStoreSubscribe(useStoreField(CONSUMABLE_ORDER_FIELDS)!, () => consumableOrderOf(player));
	const hasList = rows.filter(row => row.kind === 'toggle' && row.listed && offers(row, player)).length > 1;
	const render = (row: Row, index: number) => {
		switch (row.kind) {
			case 'choice':
				return (
					<ChoiceRow
						key={index}
						player={player}
						config={row.config}
						label={row.label}
						note={row.note}
						emptyDetail={row.scroll ? coveredBy(player, row.config) : undefined}
						detail={value => statDetail(value, where)}
					/>
				);
			case 'add-toggle':
				return hasList && <AddToggleField key={index} player={player} toggles={row.toggles} />;
			case 'toggle':
				return (
					<ToggleRow
						// The EP order moves the rows, and a row keeps its consumable's value and stored pick.
						key={row.config.consumable.id}
						player={player}
						config={row.config}
						hideWhenOff={row.listed && hasList}
						detail={statDetail(row.config.consumable.id, where)}
					/>
				);
		}
	};
	const slots = rows.flatMap((row, index) => (row.kind === 'toggle' ? [] : [render(row, index)]));
	const toggles = rows.flatMap((row, index) => (row.kind === 'toggle' ? [render(row, index)] : []));
	return (
		<div data-testid="consumes-section" hidden={hidden || !rows.some(row => offers(row, player))}>
			<FieldSection title={title}>
				{slots.length > 0 && <OptionGrid>{slots}</OptionGrid>}
				{toggles.length > 0 && <OptionGrid rows>{toggles}</OptionGrid>}
				{after}
			</FieldSection>
		</div>
	);
};

const choice = (config: ConsumeConfig, label?: string, note?: string): Row => ({ kind: 'choice', config, label, note });
const toggle = (config: ConsumeToggle): Row => ({ kind: 'toggle', config });
// The rarely picked consumables: a row for each one that is on, and one list that adds the rest, where there are several.
const listed = (toggles: ReadonlyArray<ConsumeToggle>): Array<Row> => [
	...toggles.map((config): Row => ({ kind: 'toggle', config, listed: true })),
	{ kind: 'add-toggle', toggles },
];
const slot = (key: string) => i18n.t(`settings_tab.consumables.slots.${key}`);
const title = (key: string) => i18n.t(`settings_tab.consumables.${key}.title`);

/**
 * Every consumable slot by section. A slot is a field whose list names each option, an on/off consumable a row. Stones,
 * oils and poisons go by hand, as both hands can hold the same pick and a filled field does not name its hand.
 */
export const ConsumesPicker = ({ encounterConsumes = true }: ConsumesPickerProps) => {
	const player = usePlayer() as Player<any>;
	const sim = useSim();
	const configs = useMemo(() => consumeConfigs(player, Database.getSync()), [player]);
	const showAllFood = useSimStore('filters').showAllFood;
	const order = useStoreSubscribe(useStoreField(CONSUMABLE_ORDER_FIELDS)!, () => consumableOrderOf(player));
	const { explosiveExtras, miscellaneous } = useMemo(() => {
		const ordered = (toggles: ReadonlyArray<ConsumeToggle>) => orderedByEp(toggles, toggle => toggle.consumable, order);
		return { explosiveExtras: ordered(configs.explosiveExtras), miscellaneous: ordered(configs.miscellaneous) };
	}, [configs, order]);
	const elixirNote = i18n.t('settings_tab.consumables.elixirs.elixir_note');

	return (
		// Wide enough, the potions, the flask and elixirs and the scrolls make one column and the rest a second. The width is
		// in px, as a rem is smaller below `fhd`, and `OptionGrid` reads the same one.
		<div className="@container/consumes">
			<div className="grid gap-x-8 gap-y-4 @min-[512px]/consumes:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-4">
					{encounterConsumes && (
						<Section
							title={title('potions')}
							rows={[
								choice(configs.offensivePotion),
								choice(configs.defensivePotion),
								choice(configs.resourcePotion),
								choice(configs.conjured, slot('conjured')),
							]}
						/>
					)}
					<Section
						title={title('elixirs')}
						rows={[
							choice(configs.flask, slot('flask'), i18n.t('settings_tab.consumables.elixirs.flask_note')),
							choice(configs.battleElixir, slot('battle_elixir'), elixirNote),
							choice(configs.guardianElixir, slot('guardian_elixir'), elixirNote),
						]}
					/>
					<Section title={title('scrolls')} rows={configs.scrolls.map((config): Row => ({ kind: 'choice', config, scroll: true }))} />
				</div>
				<div className="flex min-w-0 flex-col gap-4">
					<Section
						title={title('food')}
						rows={[choice(configs.food, slot('food'))]}
						after={
							<div className="flex justify-end">
								<Switch
									size="sm"
									label={i18n.t('settings_tab.consumables.filters.show_all_food')}
									value={showAllFood}
									onChange={next => sim.setFilters({ ...sim.getFilters(), showAllFood: next })}
								/>
							</div>
						}
					/>
					{encounterConsumes && (
						<Section title={title('engineering')} rows={[choice(configs.explosive, slot('explosive')), ...explosiveExtras.map(toggle)]} />
					)}
					<Section title={translateSlotName(ItemSlot.ItemSlotMainHand)} rows={[choice(configs.mhImbue, slot('imbue'))]} />
					<Section title={translateSlotName(ItemSlot.ItemSlotOffHand)} rows={[choice(configs.ohImbue, slot('imbue'))]} />
					{/* Hidden rather than left out in a gear planner: the mounted rows zero a drums or pet pick the player can no
					    longer make, and restore it if the profession comes back. */}
					<Section title={title('drums')} hidden={!encounterConsumes} rows={[choice(configs.drums, slot('drums'))]} />
					<Section
						title={title('pet')}
						hidden={!encounterConsumes}
						rows={[choice(configs.petFood, slot('pet_food')), ...configs.petScrolls.map(toggle)]}
					/>
					{encounterConsumes && <Section title={title('miscellaneous')} rows={listed(miscellaneous)} />}
				</div>
			</div>
		</div>
	);
};
