import { type ArmorType, Faction, ItemQuality, type ItemSlot, type MobType, type RangedWeaponType, type Stat, type WeaponType } from '@generated/proto/common';
import { type DatabaseFilters, FactionFilter, type UIZone } from '@generated/proto/ui';
import i18n from '@i18n/config';
import {
	translateArmorType,
	translateItemQuality,
	translateMobType,
	translateRangedWeaponType,
	translateSourceFilter,
	translateStat,
	translateWeaponType,
} from '@i18n/localization';
import { usePlayer } from '@sim/context/SimHostContext';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { Sim } from '@sim/sim';
import { subscribeSimField } from '@sim/state/subscriptions';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { Dialog } from '@ui-kit/Dialog';
import { MultiComboBox } from '@ui-kit/MultiComboBox';
import { NumberField } from '@ui-kit/TextField';
import { useMemo } from 'react';

import { useFiltersMenu } from '../../hooks/useFiltersMenu';
import { activeFilterCount, type FiltersMenuRow, filtersMenuRows, resetGearFilters } from '../../model/active_filters';
import { MenuSection } from './MenuSection';

const factionLabels: Record<Faction, string> = {
	[Faction.Unknown]: i18n.t('gear_tab.gear_picker.filters.faction_labels.none'),
	[Faction.Alliance]: i18n.t('gear_tab.gear_picker.filters.faction_labels.alliance_only'),
	[Faction.Horde]: i18n.t('gear_tab.gear_picker.filters.faction_labels.horde_only'),
};

type FilterListField = { [K in keyof DatabaseFilters]-?: DatabaseFilters[K] extends Array<number> ? K : never }[keyof DatabaseFilters];
// The fields one multi-pick combo box edits. A pick narrows the item list.
type MultiPickField = 'mobTypes' | 'itemStats' | 'itemQualities';
type FilterNumberField = Exclude<
	{ [K in keyof DatabaseFilters]-?: DatabaseFilters[K] extends number ? K : never }[keyof DatabaseFilters],
	'factionFilter' | 'factionRestriction'
>;

const SPEED_OPTIONS = { float: true, positive: true };

// Lower qualities are never worth filtering for, and the database holds no higher one.
const FILTER_QUALITIES = [ItemQuality.ItemQualityUncommon, ItemQuality.ItemQualityRare, ItemQuality.ItemQualityEpic, ItemQuality.ItemQualityLegendary];

export interface FiltersMenuViewProps {
	/** The rows to show: a slot's (`filtersMenuRows`), or the ones a list of several slots can use. */
	rows: ReadonlyArray<FiltersMenuRow>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	filters: DatabaseFilters;
	/** Hands over an edit. The caller applies it to the current filters and stores the result. */
	onFiltersChange: (edit: (filters: DatabaseFilters) => void) => void;
	armorTypes: ReadonlyArray<ArmorType>;
	weaponTypes: ReadonlyArray<WeaponType>;
	rangedWeaponTypes: ReadonlyArray<RangedWeaponType>;
	/** The mob types some item has a bonus against. Picking one narrows the list to those items. */
	mobTypes?: ReadonlyArray<MobType>;
	/** The stats some item carries, by itself or with a random suffix. Picking several narrows the list to the items with all of them. */
	itemStats?: ReadonlyArray<Stat>;
	/** The qualities on offer. Picking several narrows the list to the items of any of them. */
	itemQualities?: ReadonlyArray<ItemQuality>;
	canDualWield: boolean;
	/** The player's race's faction, which names the faction filter's default option. */
	raceFaction: Faction;
	/** The raid zones some item drops in, one toggle each. */
	raidZones: ReadonlyArray<UIZone>;
}

// Reset is off while no shown row narrows the list, as the Filters button's count is then 0. A press resets every row, the ones another slot shows included.
export const FiltersMenuView = ({
	rows,
	open,
	onOpenChange,
	filters,
	onFiltersChange,
	armorTypes,
	weaponTypes,
	rangedWeaponTypes,
	mobTypes = [],
	itemStats = [],
	itemQualities = [],
	canDualWield,
	raceFaction,
	raidZones,
}: FiltersMenuViewProps) => {
	const shown = new Set(rows);
	const listToggle = (field: FilterListField, value: number, id: string, label: string) => (
		<BooleanPicker
			key={id}
			id={id}
			label={label}
			layout="inline"
			size="xs"
			value={(filters as Record<FilterListField, Array<number>>)[field].includes(value)}
			onChange={checked =>
				onFiltersChange(next => {
					const lists = next as Record<FilterListField, Array<number>>;
					lists[field] = checked ? [...lists[field], value] : lists[field].filter(entry => entry != value);
				})
			}
		/>
	);

	const numberInput = (field: FilterNumberField, id: string, label: string, options: { float?: boolean; positive?: boolean; showZeroes?: boolean }) => (
		<NumberField
			id={id}
			label={label}
			{...options}
			value={filters[field]}
			onChange={value =>
				onFiltersChange(next => {
					next[field] = value;
				})
			}
		/>
	);

	const multiPicker = <T extends number>(field: MultiPickField, id: string, label: string, types: ReadonlyArray<T>, translate: (type: T) => string) => {
		// A stored pick no item carries any more stays on offer, so its chip is there to remove it.
		const offered = [...new Set([...types, ...(filters[field] as ReadonlyArray<number> as ReadonlyArray<T>)])].sort((a, b) => a - b);
		if (!offered.length) return null;
		return (
			<MultiComboBox
				id={id}
				label={label}
				className="min-w-0 flex-col items-stretch"
				placeholder={i18n.t('gear_tab.gear_picker.filters.bonus.any')}
				emptyText={i18n.t('gear_tab.gear_picker.filters.bonus.empty')}
				removeLabel={i18n.t('gear_tab.gear_picker.filters.bonus.remove')}
				openLabel={i18n.t('gear_tab.gear_picker.filters.bonus.open')}
				values={offered.map(type => ({ name: translate(type), value: type }))}
				value={filters[field]}
				onChange={picked =>
					onFiltersChange(next => {
						(next as Record<typeof field, Array<number>>)[field] = picked;
					})
				}
				testId={id}
			/>
		);
	};
	const multiCount = (field: MultiPickField, types: ReadonlyArray<number>) => types.length + filters[field].length;

	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			testId="filters-menu"
			size="md"
			bodyClassName="gap-2"
			title={i18n.t('gear_tab.gear_picker.filters.title')}
			footer={
				<Button
					variant="outline-primary"
					size="sm"
					data-testid="filters-reset"
					disabled={activeFilterCount(filters, rows, { armorTypes, weaponTypes, rangedWeaponTypes, raidZones }) === 0}
					onClick={() => onFiltersChange(next => resetGearFilters(next, armorTypes))}>
					{i18n.t('gear_tab.gear_picker.filters.reset')}
				</Button>
			}>
			{(shown.has('ilvl') || shown.has('faction')) && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.general')}>
					{shown.has('ilvl') && (
						<div className="relative grid grid-cols-2 gap-x-(--modal-padding)">
							{numberInput('minIlvl', 'filters-min-ilvl', i18n.t('gear_tab.gear_picker.filters.min_ilvl'), { showZeroes: false })}
							<span className="absolute bottom-0 left-1/2 -translate-x-1/2 py-2">-</span>
							{numberInput('maxIlvl', 'filters-max-ilvl', i18n.t('gear_tab.gear_picker.filters.max_ilvl'), { showZeroes: false })}
						</div>
					)}
					{shown.has('faction') && (
						<ChoiceField
							id="filters-faction-restriction"
							label={i18n.t('gear_tab.gear_picker.filters.faction_restrictions')}
							options={[
								{ value: FactionFilter.FactionFilterRace, label: factionLabels[raceFaction] },
								{ value: FactionFilter.FactionFilterAny, label: factionLabels[Faction.Unknown] },
							]}
							value={filters.factionFilter}
							onChange={value =>
								onFiltersChange(next => {
									next.factionFilter = value;
								})
							}
						/>
					)}
				</MenuSection>
			)}
			{shown.has('quality') && multiCount('itemQualities', itemQualities) > 0 && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.quality.title')}>
					{multiPicker(
						'itemQualities',
						'filters-item-quality',
						i18n.t('gear_tab.gear_picker.filters.quality.label'),
						itemQualities,
						translateItemQuality,
					)}
				</MenuSection>
			)}
			{shown.has('stats') && multiCount('itemStats', itemStats) > 0 && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.stats.title')}>
					{multiPicker('itemStats', 'filters-item-stats', i18n.t('gear_tab.gear_picker.filters.stats.label'), itemStats, translateStat)}
				</MenuSection>
			)}
			{shown.has('sources') && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.source')} className="ui-filters-menu-section-bool-list">
					{Sim.ALL_SOURCES.map(source => {
						const label = translateSourceFilter(source);
						return label ? listToggle('sources', source, `filters-source-${source}`, label) : null;
					})}
					<BooleanPicker
						id="filters-source-world-drop"
						label={i18n.t('common.sources.world_drop')}
						layout="inline"
						size="xs"
						value={!filters.hideWorldDrops}
						onChange={checked =>
							onFiltersChange(next => {
								next.hideWorldDrops = !checked;
							})
						}
					/>
				</MenuSection>
			)}
			{shown.has('raids') && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.raids')} className="ui-filters-menu-section-bool-list">
					{raidZones.map(zone => (
						<BooleanPicker
							key={zone.id}
							id={`filters-raid-${zone.id}`}
							label={zone.name}
							layout="inline"
							size="xs"
							value={!filters.hiddenRaidZoneIds.includes(zone.id)}
							onChange={checked =>
								onFiltersChange(next => {
									next.hiddenRaidZoneIds = checked
										? next.hiddenRaidZoneIds.filter(id => id != zone.id)
										: [...next.hiddenRaidZoneIds, zone.id];
								})
							}
						/>
					))}
				</MenuSection>
			)}
			{shown.has('bonus') && multiCount('mobTypes', mobTypes) > 0 && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.filters.bonus.title')}>
					{multiPicker('mobTypes', 'filters-bonus-mob-type', i18n.t('gear_tab.gear_picker.filters.bonus.mob_type'), mobTypes, translateMobType)}
				</MenuSection>
			)}
			{shown.has('armor') && armorTypes.length > 1 && (
				<MenuSection name={i18n.t('gear_tab.gear_picker.armor_type')} className="ui-filters-menu-section-bool-list">
					{armorTypes.map(armorType => listToggle('armorTypes', armorType, `filters-armor-type-${armorType}`, translateArmorType(armorType)))}
				</MenuSection>
			)}
			{shown.has('weapons') && weaponTypes.length > 0 && (
				<>
					<MenuSection name={i18n.t('gear_tab.gear_picker.weapon_type')} className="ui-filters-menu-section-bool-list">
						{weaponTypes.map(weaponType =>
							listToggle('weaponTypes', weaponType, `filters-weapon-type-${weaponType}`, translateWeaponType(weaponType)),
						)}
					</MenuSection>
					<MenuSection name={i18n.t('gear_tab.gear_picker.weapon_speed')} className="ui-filters-menu-section-number-list">
						{numberInput('minMhWeaponSpeed', 'filters-min-weapon-speed', i18n.t('gear_tab.gear_picker.min_mh_speed'), SPEED_OPTIONS)}
						{numberInput('maxMhWeaponSpeed', 'filters-max-weapon-speed', i18n.t('gear_tab.gear_picker.max_mh_speed'), SPEED_OPTIONS)}
						{canDualWield && (
							<>
								{numberInput('minOhWeaponSpeed', 'filters-min-oh-weapon-speed', i18n.t('gear_tab.gear_picker.min_oh_speed'), SPEED_OPTIONS)}
								{numberInput('maxOhWeaponSpeed', 'filters-max-oh-weapon-speed', i18n.t('gear_tab.gear_picker.max_oh_speed'), SPEED_OPTIONS)}
							</>
						)}
					</MenuSection>
				</>
			)}
			{shown.has('ranged') && rangedWeaponTypes.length > 1 && (
				<>
					<MenuSection name={i18n.t('gear_tab.gear_picker.ranged_weapon_type')} className="ui-filters-menu-section-bool-list">
						{rangedWeaponTypes.map(rangedWeaponType =>
							listToggle(
								'rangedWeaponTypes',
								rangedWeaponType,
								`filter-ranged-weapon-type-${rangedWeaponType}`,
								translateRangedWeaponType(rangedWeaponType),
							),
						)}
					</MenuSection>
					<MenuSection name={i18n.t('gear_tab.gear_picker.ranged_weapon_speed')} className="ui-filters-menu-section-number-list">
						{numberInput('minRangedWeaponSpeed', 'filters-min-ranged-weapon-speed', i18n.t('gear_tab.gear_picker.min_ranged_speed'), SPEED_OPTIONS)}
						{numberInput('maxRangedWeaponSpeed', 'filters-max-ranged-weapon-speed', i18n.t('gear_tab.gear_picker.max_ranged_speed'), SPEED_OPTIONS)}
					</MenuSection>
				</>
			)}
		</Dialog>
	);
};

export interface FiltersMenuProps {
	slot: ItemSlot;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export const FiltersMenu = ({ slot, open, onOpenChange }: FiltersMenuProps) => {
	const sim = usePlayer().sim;
	const filters = useStoreSubscribe(subscribeSimField(sim, 'filters'), () => sim.getFilters());
	const items = useMemo(() => sim.db.getAllItems(), [sim.db]);
	const menu = useFiltersMenu({ filters, setFilters: next => sim.setFilters(next), items });

	return (
		<FiltersMenuView
			rows={filtersMenuRows(slot)}
			open={open}
			onOpenChange={onOpenChange}
			{...menu}
			itemQualities={FILTER_QUALITIES}
			raidZones={sim.db.getRaidDropZones()}
		/>
	);
};
