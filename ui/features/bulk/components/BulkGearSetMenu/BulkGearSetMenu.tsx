import { Menu as BaseMenu } from '@base-ui/react/menu';
import { gearSetData, gearSetPresets, loadGearSet, serializeGearSet } from '@features/gear/components/SavedGear/utils';
import { useSavedGear } from '@features/gear/hooks/useSavedGear';
import { useSavedPanel } from '@features/hooks/useSavedPanel';
import type { SavedGearSet } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { subscribePlayerChange } from '@sim/state/subscriptions';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Menu, MenuItem } from '@ui-kit/Menu';
import type { SavedDataPanelEntry } from '@ui-kit/SavedDataPanel';
import { useMemo } from 'react';

import { refName } from '../../model/builds/saved_refs';

export interface BulkGearSetOption {
	key: string;
	label: string;
	/** The worn gear is this set. */
	active: boolean;
	disabled?: boolean;
	onSelect: () => void;
}

export interface BulkGearSetMenuViewProps {
	presets: readonly BulkGearSetOption[];
	saved: readonly BulkGearSetOption[];
	disabled?: boolean;
}

// A group with its label, so a screen reader says which list an item is in: a preset and a saved set can share a name.
const section = (title: string, items: readonly BulkGearSetOption[], className?: string) =>
	items.length > 0 && (
		<BaseMenu.Group render={<li />} className={className}>
			<BaseMenu.GroupLabel className="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</BaseMenu.GroupLabel>
			<ul role="none" className="m-0 list-none p-0">
				{items.map(item => (
					<MenuItem
						key={item.key}
						layout="row"
						className="gap-4"
						testId="bulk-gear-set-option"
						disabled={item.disabled}
						aria-current={item.active || undefined}
						onClick={item.onSelect}>
						<span className="truncate" title={item.label}>
							{item.label}
						</span>
						{item.active && <Icon name="check" className="ml-auto text-brand" />}
					</MenuItem>
				))}
			</ul>
		</BaseMenu.Group>
	);

export const BulkGearSetMenuView = ({ presets, saved, disabled }: BulkGearSetMenuViewProps) => {
	if (!presets.length && !saved.length) return null;
	const worn = [...presets, ...saved].find(item => item.active)?.label;
	const name = worn ?? i18n.t('bulk_tab.gear_strip.sets.custom');

	return (
		<Menu
			surface="menu"
			side="bottom"
			align="end"
			className="max-h-80 max-w-72 overflow-y-auto"
			trigger={
				<>
					<span className="truncate" title={name}>
						{name}
					</span>
					<Icon name="caret-down" />
				</>
			}
			triggerRender={<Button variant="outline-field" size="sm" className="flex max-w-44 min-w-0 items-center gap-2 data-custom:text-muted" />}
			triggerProps={{
				'aria-label': i18n.t('bulk_tab.gear_strip.sets.label', { name }),
				'data-testid': 'bulk-gear-set-menu',
				'data-custom': worn ? undefined : '',
				disabled,
			}}>
			{section(i18n.t('bulk_tab.gear_strip.sets.presets'), presets)}
			{section(i18n.t('bulk_tab.gear_strip.sets.saved'), saved, presets.length > 0 ? 'mt-1 border-t border-surface-border' : undefined)}
		</Menu>
	);
};

// A set loads onto the character as its chip on the Gear tab does: a preset clears the bonus stats, a saved set brings its own.
export const BulkGearSetMenu = () => {
	const host = useSimHost();
	const { player } = host;
	const ready = useSimReady();
	const specPresets = useSpecPresets();
	const presets = useMemo(() => (ready ? gearSetPresets(specPresets, host) : []), [ready, specPresets, host]);
	const panel = useSavedPanel({
		label: i18n.t('gear_tab.gear_sets.gear_set'),
		storage: useSavedGear(),
		current: useStoreSubscribe(subscribePlayerChange(player), () => gearSetData(player)),
		serialize: serializeGearSet,
		load: entry => loadGearSet(entry, host),
	});

	const option = (entry: SavedDataPanelEntry<SavedGearSet>, key: string, label: string): BulkGearSetOption => ({
		key,
		label,
		active: entry.json === panel.currentJson,
		disabled: entry.disabled,
		onSelect: () => {
			panel.onLoad(entry);
			entry.afterLoad?.();
		},
	});

	return (
		<BulkGearSetMenuView
			disabled={!ready}
			presets={presets.map((entry, index) =>
				option(
					entry,
					`preset-${index}`,
					refName({ name: entry.name, preset: true, group: specPresets.gear[index].group, phase: specPresets.gear[index].phase }),
				),
			)}
			saved={panel.userData.map(entry => option(entry, `saved-${entry.name}`, entry.name))}
		/>
	);
};
