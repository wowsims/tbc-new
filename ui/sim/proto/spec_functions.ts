// The per-spec function table: how to create, compare, copy and serialize each
// spec's rotation, talents and options protos, plus the narrowing helper that
// reaches it. The types it is indexed by live in ./spec_types.
import { Player } from '@generated/proto/api';
import { Spec } from '@generated/proto/common';
import {
	BalanceDruid,
	BalanceDruid_Options,
	BalanceDruid_Rotation,
	DruidTalents,
	FeralBearDruid,
	FeralBearDruid_Options,
	FeralBearDruid_Rotation,
	FeralCatDruid,
	FeralCatDruid_Options,
	FeralCatDruid_Rotation,
	RestorationDruid,
	RestorationDruid_Options,
	RestorationDruid_Rotation,
} from '@generated/proto/druid';
import { Hunter, Hunter_Options, Hunter_Rotation, HunterTalents } from '@generated/proto/hunter';
import { Mage, Mage_Options, Mage_Rotation, MageTalents } from '@generated/proto/mage';
import {
	HolyPaladin,
	HolyPaladin_Options,
	HolyPaladin_Rotation,
	PaladinTalents,
	ProtectionPaladin,
	ProtectionPaladin_Options,
	ProtectionPaladin_Rotation,
	RetributionPaladin,
	RetributionPaladin_Options,
	RetributionPaladin_Rotation,
} from '@generated/proto/paladin';
import {
	DpsPriest,
	DpsPriest_Options,
	DpsPriest_Rotation,
	HealerPriest,
	HealerPriest_Options,
	HealerPriest_Rotation,
	PriestTalents,
} from '@generated/proto/priest';
import { Rogue, Rogue_Options, Rogue_Rotation, RogueTalents } from '@generated/proto/rogue';
import {
	ElementalShaman,
	ElementalShaman_Options,
	ElementalShaman_Rotation,
	EnhancementShaman,
	EnhancementShaman_Options,
	EnhancementShaman_Rotation,
	RestorationShaman,
	RestorationShaman_Options,
	RestorationShaman_Rotation,
	ShamanTalents,
} from '@generated/proto/shaman';
import type { SavedSettings } from '@generated/proto/ui';
import { Warlock, Warlock_Options, Warlock_Rotation, WarlockTalents } from '@generated/proto/warlock';
import {
	DpsWarrior,
	DpsWarrior_Options,
	DpsWarrior_Rotation,
	ProtectionWarrior,
	ProtectionWarrior_Options,
	ProtectionWarrior_Rotation,
	WarriorTalents,
} from '@generated/proto/warrior';
import type { IMessageType } from '@protobuf-ts/runtime';

import type { SpecOptions, SpecRotation, SpecTalents, SpecTypeFunctions } from './spec_types';
import { UnknownRotation, UnknownSpecOptions, UnknownTalents } from './spec_types';

type KnownSpec = Exclude<Spec, Spec.SpecUnknown>;

type SpecArm = Exclude<Player['spec'], { oneofKind: undefined }>;

// `kind` and `player` are checked as a pair, by the message's fields: two specs whose messages have the same shape pass for each other.
type SpecMessages<SpecType extends Spec> = {
	rotation: IMessageType<SpecRotation<SpecType>>;
	talents: IMessageType<SpecTalents<SpecType>>;
	options: IMessageType<SpecOptions<SpecType>>;
} & {
	[Kind in SpecArm['oneofKind']]: {
		kind: Kind;
		player: IMessageType<Extract<SpecArm, { oneofKind: Kind }> extends Record<Kind, infer Message extends object> ? Message : never>;
	};
}[SpecArm['oneofKind']];

const SPEC_MESSAGES: { [SpecType in KnownSpec]: SpecMessages<SpecType> } = {
	// Druid
	[Spec.SpecBalanceDruid]: {
		kind: 'balanceDruid',
		player: BalanceDruid,
		rotation: BalanceDruid_Rotation,
		talents: DruidTalents,
		options: BalanceDruid_Options,
	},
	[Spec.SpecFeralCatDruid]: {
		kind: 'feralCatDruid',
		player: FeralCatDruid,
		rotation: FeralCatDruid_Rotation,
		talents: DruidTalents,
		options: FeralCatDruid_Options,
	},
	[Spec.SpecFeralBearDruid]: {
		kind: 'feralBearDruid',
		player: FeralBearDruid,
		rotation: FeralBearDruid_Rotation,
		talents: DruidTalents,
		options: FeralBearDruid_Options,
	},
	[Spec.SpecRestorationDruid]: {
		kind: 'restorationDruid',
		player: RestorationDruid,
		rotation: RestorationDruid_Rotation,
		talents: DruidTalents,
		options: RestorationDruid_Options,
	},
	// Hunter
	[Spec.SpecHunter]: { kind: 'hunter', player: Hunter, rotation: Hunter_Rotation, talents: HunterTalents, options: Hunter_Options },
	// Mage
	[Spec.SpecMage]: { kind: 'mage', player: Mage, rotation: Mage_Rotation, talents: MageTalents, options: Mage_Options },
	// Paladin
	[Spec.SpecHolyPaladin]: { kind: 'holyPaladin', player: HolyPaladin, rotation: HolyPaladin_Rotation, talents: PaladinTalents, options: HolyPaladin_Options },
	[Spec.SpecProtectionPaladin]: {
		kind: 'protectionPaladin',
		player: ProtectionPaladin,
		rotation: ProtectionPaladin_Rotation,
		talents: PaladinTalents,
		options: ProtectionPaladin_Options,
	},
	[Spec.SpecRetributionPaladin]: {
		kind: 'retributionPaladin',
		player: RetributionPaladin,
		rotation: RetributionPaladin_Rotation,
		talents: PaladinTalents,
		options: RetributionPaladin_Options,
	},
	// Priest
	[Spec.SpecDpsPriest]: { kind: 'dpsPriest', player: DpsPriest, rotation: DpsPriest_Rotation, talents: PriestTalents, options: DpsPriest_Options },
	[Spec.SpecHealerPriest]: {
		kind: 'healerPriest',
		player: HealerPriest,
		rotation: HealerPriest_Rotation,
		talents: PriestTalents,
		options: HealerPriest_Options,
	},
	// Rogue
	[Spec.SpecRogue]: { kind: 'rogue', player: Rogue, rotation: Rogue_Rotation, talents: RogueTalents, options: Rogue_Options },
	// Shaman
	[Spec.SpecElementalShaman]: {
		kind: 'elementalShaman',
		player: ElementalShaman,
		rotation: ElementalShaman_Rotation,
		talents: ShamanTalents,
		options: ElementalShaman_Options,
	},
	[Spec.SpecEnhancementShaman]: {
		kind: 'enhancementShaman',
		player: EnhancementShaman,
		rotation: EnhancementShaman_Rotation,
		talents: ShamanTalents,
		options: EnhancementShaman_Options,
	},
	[Spec.SpecRestorationShaman]: {
		kind: 'restorationShaman',
		player: RestorationShaman,
		rotation: RestorationShaman_Rotation,
		talents: ShamanTalents,
		options: RestorationShaman_Options,
	},
	// Warlock
	[Spec.SpecWarlock]: { kind: 'warlock', player: Warlock, rotation: Warlock_Rotation, talents: WarlockTalents, options: Warlock_Options },
	// Warrior
	[Spec.SpecDpsWarrior]: { kind: 'dpsWarrior', player: DpsWarrior, rotation: DpsWarrior_Rotation, talents: WarriorTalents, options: DpsWarrior_Options },
	[Spec.SpecProtectionWarrior]: {
		kind: 'protectionWarrior',
		player: ProtectionWarrior,
		rotation: ProtectionWarrior_Rotation,
		talents: WarriorTalents,
		options: ProtectionWarrior_Options,
	},
};

const functionsOf = ({ kind, rotation, talents, options }: SpecMessages<any>): SpecTypeFunctions<any> => ({
	rotationCreate: () => rotation.create(),
	rotationEquals: (a, b) => rotation.equals(a, b),
	rotationCopy: a => rotation.clone(a),
	rotationToJson: a => rotation.toJson(a),
	rotationFromJson: obj => rotation.fromJson(obj),

	talentsCreate: () => talents.create(),
	talentsEquals: (a, b) => talents.equals(a, b),
	talentsCopy: a => talents.clone(a),
	talentsToJson: a => talents.toJson(a),
	talentsFromJson: obj => talents.fromJson(obj),

	optionsCreate: () => options.create({ classOptions: {} }),
	optionsEquals: (a, b) => options.equals(a, b),
	optionsCopy: a => options.clone(a),
	optionsToJson: a => options.toJson(a),
	optionsFromJson: obj => options.fromJson(obj),
	optionsFromPlayer: player =>
		player.spec.oneofKind === kind ? (player.spec as any)[kind].options || options.create() : options.create({ classOptions: {} }),
});

export const specTypeFunctions: Record<Spec, SpecTypeFunctions<any>> = {
	[Spec.SpecUnknown]: {
		rotationCreate: () => new UnknownRotation(),
		rotationEquals: (_a, _b) => true,
		rotationCopy: _a => new UnknownRotation(),
		rotationToJson: _a => undefined,
		rotationFromJson: _obj => new UnknownRotation(),

		talentsCreate: () => new UnknownTalents(),
		talentsEquals: (_a, _b) => true,
		talentsCopy: _a => new UnknownTalents(),
		talentsToJson: _a => undefined,
		talentsFromJson: _obj => new UnknownTalents(),

		optionsCreate: () => new UnknownSpecOptions(),
		optionsEquals: (_a, _b) => true,
		optionsCopy: _a => new UnknownSpecOptions(),
		optionsToJson: _a => undefined,
		optionsFromJson: _obj => new UnknownSpecOptions(),
		optionsFromPlayer: _player => new UnknownSpecOptions(),
	},
	...(Object.fromEntries(Object.entries(SPEC_MESSAGES).map(([spec, messages]) => [spec, functionsOf(messages)])) as Record<
		KnownSpec,
		SpecTypeFunctions<any>
	>),
	[Spec.SpecProtectionWarrior]: {
		...functionsOf(SPEC_MESSAGES[Spec.SpecProtectionWarrior]),
		// Another spec's player gives no class options here, so setSpecOptions keeps the ones the warrior has.
		optionsFromPlayer: player =>
			(player.spec.oneofKind === 'protectionWarrior' && player.spec.protectionWarrior.options) || ProtectionWarrior_Options.create(),
	},
};

// True when `entry` holds spec options for the spec `live` is. An entry with none, or with another spec's, holds nothing to apply.
export const isSameSpecArm = (entry: Player['spec'], live: Player['spec']): boolean => entry.oneofKind !== undefined && entry.oneofKind === live.oneofKind;

// An entry without spec options for the live spec takes the live ones, which loading it keeps.
export const withLiveSpecOptions = (settings: SavedSettings, live: SavedSettings | null): SavedSettings =>
	!live || isSameSpecArm(settings.spec, live.spec) ? settings : { ...settings, spec: live.spec };

// Returns a copy of playerOptions, with the class field set.
export function withSpec<SpecType extends Spec>(spec: Spec, player: Player, specOptions: SpecOptions<SpecType>): Player {
	const copy = Player.clone(player);

	const messages = spec === Spec.SpecUnknown ? undefined : SPEC_MESSAGES[spec];
	if (messages) {
		copy.spec = { oneofKind: messages.kind, [messages.kind]: messages.player.create({ options: specOptions }) } as Player['spec'];
	}
	return copy;
}

/**
 * The spec rotation a Simple rotation's json stores. An empty json is the spec's default rotation: a Simple
 * rotation gets its json only once a rotation option is set, so picking a cooldown first leaves it empty.
 */
export function simpleSpecRotationFromJson<SpecType extends Spec>(functions: SpecTypeFunctions<SpecType>, jsonStr: string): SpecRotation<SpecType> {
	if (!jsonStr) {
		return functions.rotationCreate();
	}

	try {
		const json = JSON.parse(jsonStr);
		return functions.rotationFromJson(json);
	} catch (e) {
		console.warn(`Error parsing rotation spec options: ${e}\n\nSpec options: '${jsonStr}'`);
		return functions.rotationCreate();
	}
}
