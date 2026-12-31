import { Player as PlayerProto } from '@generated/proto/api';
import { APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { Cooldowns, EquipmentSpec, Spec } from '@generated/proto/common';
import { IndividualSimSettings, SimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { IMessageType, JsonObject } from '@protobuf-ts/runtime';
import { SIM_CATEGORY_OF_KEY, SimSettingCategories } from '@sim/constants/sim_settings';
import { PlayerSpecs } from '@sim/player/specs';
import { Database } from '@sim/proto/database';
import type { IndividualSimHost } from '@sim/sim_host';
import { batch } from '@sim/state/batch';
import { withViewerStatFilters } from '@sim/state/stat_filter_sharing';
import { toastManager } from '@ui-kit/Toast';

import { sections } from '../../../../sim/siml/forms.json';
import { SIML_ROTATION_FILE, SIML_SETUP_FILE } from '../exporters/siml';
import { IMPORT_EXPORT_ICONS } from '../icons';
import { located, parseSiml, specField } from '../siml_client';
import { loadBatchLeftovers, loadImportedSettings, nothingForPage } from './load_imported_settings';
import { requireClass } from './require_class';
import { type ImporterDefinition, ImportProblems } from './types';

// The messages whose every field is a setting of its own. Any other message is one setting.
const BY_FIELD: ReadonlySet<IMessageType<any>> = new Set([IndividualSimSettings, PlayerProto, SimSettings]);

/**
 * `page` with each field of `file` that its JSON writes: a message of BY_FIELD field by field, any other whole. The
 * JSON leaves out a field the file does not set, and one it sets to the default, so either keeps the page's value.
 * An empty section still empties a message such as the consumables.
 */
const overPage = <T extends object>(type: IMessageType<T>, page: T, file: T): T => {
	const written = type.toJson(file) as JsonObject;
	const [from, to] = [file as Record<string, any>, page as Record<string, any>];
	for (const field of type.fields) {
		if (!(field.jsonName in written)) continue;
		const name = field.oneof ?? field.localName;
		const by = field.kind === 'message' && !field.repeat && !field.oneof && BY_FIELD.has(field.T()) ? field.T() : undefined;
		to[name] = by ? overPage(by, to[name] ?? by.create(), from[name]) : from[name];
	}
	return page;
};

/**
 * The page's cooldowns with those of the file over them. A `simple:` section with a `cooldowns(...)` entry holds the
 * whole list of timings, so it replaces the page's, and the `cooldowns:` section comes after it.
 */
const cooldownsOver = (page: Cooldowns, { rotation, cooldowns }: PlayerProto): Cooldowns => {
	const simple = rotation?.simple?.cooldowns;
	if (simple) page = { ...overPage(Cooldowns, page, simple), cooldowns: simple.cooldowns };
	return cooldowns ? overPage(Cooldowns, page, cooldowns) : page;
};

/**
 * Reads `text` as the file `path` names and loads the categories it holds: what the text writes replaces the page's
 * value, and what it leaves out keeps it (`overPage`).
 */
const importSiml = async (host: IndividualSimHost<any>, text: string, path: string, signal?: AbortSignal): Promise<void> => {
	const parsed = await parseSiml(host.sim, path, text);
	if (signal?.aborted) return;
	const errors = parsed.diagnostics.filter(d => !d.warning);
	if (errors.length) throw new ImportProblems(i18n.t('import.siml.error_problems'), errors.map(located));

	const written = parsed.categories.map(key => SIM_CATEGORY_OF_KEY.get(key)!);
	if (parsed.spec !== Spec.SpecUnknown) requireClass(host, PlayerSpecs.fromProto(parsed.spec).classID, written);

	const settings = parsed.settings ?? IndividualSimSettings.create();
	const player = settings.player ?? PlayerProto.create();
	// `cooldowns:` is the one rotation section that leaves the rotation alone (sim/siml/SPEC.md §6.2): a file with no
	// other loads no rotation, which the player would load as Auto.
	const categories = written.filter(category => category !== SimSettingCategories.Rotation || player.rotation);
	if (!categories.length && !player.cooldowns) throw new Error(i18n.t('import.siml.error_empty'));
	if (!player.cooldowns && nothingForPage(host, categories)) throw new Error(i18n.t('import.siml.error_nothing_here'));
	// The player loads TypeUnknown as TypeAuto, and a file only writes it with an explicit `type unknown`.
	if (player.rotation?.type === APLRotationType.TypeUnknown) throw new Error(i18n.t('import.siml.error_unknown_type'));

	if (categories.includes(SimSettingCategories.Gear)) {
		await Database.loadLeftoversIfNecessary(EquipmentSpec.create({ items: [...(player.equipment?.items ?? []), ...(player.itemSwap?.items ?? [])] }));
	}
	await loadBatchLeftovers(settings);
	if (signal?.aborted) return;

	const page = host.player.getSpec();
	if (parsed.spec !== Spec.SpecUnknown && parsed.spec !== page) {
		toastManager.add({
			variant: 'warning',
			body: i18n.t('import.siml.warning_spec', { file: specField(parsed.spec), page: specField(page) }),
			delay: 8000,
		});
	}
	const warnings = parsed.diagnostics.filter(d => d.warning);
	if (warnings.length) {
		toastManager.add({
			variant: 'warning',
			body: (
				<>
					<p>{i18n.t('import.siml.warnings')}</p>
					<ul>
						{warnings.map(located).map((line, i) => (
							<li key={i}>{line}</li>
						))}
					</ul>
				</>
			),
			delay: 8000,
		});
	}

	// The player keeps the cooldowns in the rotation, which loading one replaces: read the page's before, and set them
	// after it.
	const cooldowns = (player.cooldowns || categories.includes(SimSettingCategories.Rotation)) && cooldownsOver(host.player.getSimpleCooldowns(), player);
	batch(() => {
		// `fromProto` reads no category as every category, which a file of cooldowns alone must not do.
		if (categories.length) {
			loadImportedSettings(host, withViewerStatFilters(overPage(IndividualSimSettings, host.toProto(categories), settings), host.sim), categories);
		}
		if (cooldowns) host.player.setSimpleCooldowns(cooldowns);
	});
};

// The sections a file name's double extension may name (sim/siml/SPEC.md §1).
const SECTIONS: ReadonlySet<string> = new Set(sections.map(section => section.name));

/**
 * The name the file was given before a browser renamed it on download: a copy such as `rotation.apl (1).siml` drops
 * the count, and `Rotation.APL.siml` reads lowercase. A name whose double extension names no section reads as a full
 * setup, as pasted text does.
 */
const uploadedPath = (fileName: string) => {
	const path = fileName.toLowerCase().replace(/\s*\(\d+\)(?=\.siml$)/, '');
	const section = /\.([^.]+)\.siml$/.exec(path)?.[1];
	return section === undefined || SECTIONS.has(section) ? path : SIML_SETUP_FILE;
};

export const SIML_IMPORTER: ImporterDefinition = {
	title: i18n.t('import.siml.title'),
	icon: IMPORT_EXPORT_ICONS.siml,
	allowFileUpload: true,
	onImport: (host, data, fileName, signal) => importSiml(host, data, fileName ? uploadedPath(fileName) : SIML_SETUP_FILE, signal),
};

export const SIML_ROTATION_IMPORTER: ImporterDefinition = {
	title: i18n.t('import.siml_rotation.title'),
	icon: IMPORT_EXPORT_ICONS.siml,
	allowFileUpload: true,
	onImport: (host, data, _fileName, signal) => importSiml(host, data, SIML_ROTATION_FILE, signal),
};
