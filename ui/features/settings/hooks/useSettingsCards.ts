import {
	buffsSummary,
	type CardSummary,
	cardTitle,
	characterSummary,
	consumablesSummary,
	encounterSummary,
	optionNames,
	type SettingsCardId,
	settingsCardIds,
	type SettingsCardView,
} from '@features/settings/model/card_summaries';
import { useSimHost } from '@sim/context/SimHostContext';
import { useActionIds } from '@sim/hooks/useActionIds';
import { useReadyStoreSubscribe } from '@sim/hooks/useReadyStoreSubscribe';
import { useSimReady } from '@sim/hooks/useSimReady';
import { type StoreField, useStoreField } from '@sim/hooks/useStoreField';
import type { ResolvedIcon } from '@ui-kit/Field/types';

import { useEncounterTag } from './useEncounterTag';
import { useGroupTag } from './useGroupTag';

const CARD_FIELDS: ReadonlyArray<StoreField> = ['player:*', 'encounter:*', 'raid:buffs', 'raid:debuffs', 'raid:partyBuffs'];
const NOTHING: CardSummary = { lines: [], picks: [] };
// Keeps an icon's place while its id resolves, so the row neither jumps nor miscounts.
const PENDING: ResolvedIcon = { iconUrl: '', name: '' };

const usePickIcons = ({ picks }: CardSummary) => useActionIds(picks.map(pick => pick.actionId));

/**
 * The page's cards as they are drawn. `lastUsed` names the entry last loaded or saved in each card, which its tag
 * prefers. Until the sim is ready a card holds its title alone.
 */
export const useSettingsCards = (lastUsed: Partial<Record<SettingsCardId, string>>): SettingsCardView[] => {
	const host = useSimHost();
	const ready = useSimReady();
	const summaries = useReadyStoreSubscribe<Record<SettingsCardId, CardSummary>>(
		useStoreField(CARD_FIELDS)!,
		() => ({
			character: characterSummary(host),
			encounter: encounterSummary(host),
			consumables: consumablesSummary(host),
			buffs: buffsSummary(host),
		}),
		ready,
	) ?? { character: NOTHING, encounter: NOTHING, consumables: NOTHING, buffs: NOTHING };
	const tags: Record<SettingsCardId, string | undefined> = {
		character: useGroupTag('character', lastUsed.character),
		encounter: useEncounterTag(lastUsed.encounter),
		consumables: useGroupTag('consumables', lastUsed.consumables),
		buffs: useGroupTag('buffs', lastUsed.buffs),
	};
	const icons: Record<SettingsCardId, ReadonlyArray<ResolvedIcon | undefined>> = {
		character: usePickIcons(summaries.character),
		encounter: [],
		consumables: usePickIcons(summaries.consumables),
		buffs: usePickIcons(summaries.buffs),
	};
	const options = optionNames(summaries.character.picks, icons.character);

	return settingsCardIds(host.simDisabled).map(id => {
		const { lines, empty, picks } = summaries[id];
		return {
			id,
			title: cardTitle(id, host.simDisabled),
			tag: tags[id],
			lines: id === 'character' && options ? [...lines, options] : lines,
			empty,
			icons: picks.flatMap(({ actionId }, index) => (actionId ? [icons[id][index] ?? PENDING] : [])),
		};
	});
};
