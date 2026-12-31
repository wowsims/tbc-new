// The spec-indexed type machinery: which specs a class has, and which rotation,
// talents and options proto each spec uses. Types only - the helpers that use
// them stay in ./utils.
import { Player } from '@generated/proto/api';
import { Class, Spec } from '@generated/proto/common';
import {
	BalanceDruid_Options,
	BalanceDruid_Rotation,
	DruidOptions,
	DruidTalents,
	FeralBearDruid_Options,
	FeralBearDruid_Rotation,
	FeralCatDruid_Options,
	FeralCatDruid_Rotation,
	RestorationDruid_Options,
	RestorationDruid_Rotation,
} from '@generated/proto/druid';
import { Hunter_Options, Hunter_Rotation, HunterOptions, HunterTalents } from '@generated/proto/hunter';
import { Mage_Options, Mage_Rotation, MageOptions, MageTalents } from '@generated/proto/mage';
import {
	HolyPaladin_Options,
	HolyPaladin_Rotation,
	PaladinOptions,
	PaladinTalents,
	ProtectionPaladin_Options,
	ProtectionPaladin_Rotation,
	RetributionPaladin_Options,
	RetributionPaladin_Rotation,
} from '@generated/proto/paladin';
import { DpsPriest_Options, DpsPriest_Rotation, HealerPriest_Options, HealerPriest_Rotation, PriestOptions, PriestTalents } from '@generated/proto/priest';
import { Rogue_Options, Rogue_Rotation, RogueOptions, RogueTalents } from '@generated/proto/rogue';
import {
	ElementalShaman_Options,
	ElementalShaman_Rotation,
	EnhancementShaman_Options,
	EnhancementShaman_Rotation,
	RestorationShaman_Options,
	RestorationShaman_Rotation,
	ShamanOptions,
	ShamanTalents,
} from '@generated/proto/shaman';
import { Warlock_Options, Warlock_Rotation, WarlockOptions, WarlockTalents } from '@generated/proto/warlock';
import {
	DpsWarrior_Options,
	DpsWarrior_Rotation,
	ProtectionWarrior_Options,
	ProtectionWarrior_Rotation,
	WarriorOptions,
	WarriorTalents,
} from '@generated/proto/warrior';

// Placeholder classes to fill the Unknown Spec Type Functions entry below
type UnknownSpecs = Spec.SpecUnknown;
export class UnknownRotation {
	// eslint-disable-next-line @typescript-eslint/no-empty-function
	constructor() {}
}
export class UnknownTalents {
	// eslint-disable-next-line @typescript-eslint/no-empty-function
	constructor() {}
}
export class UnknownClassOptions {
	// eslint-disable-next-line @typescript-eslint/no-empty-function
	constructor() {}
}
export class UnknownSpecOptions {
	classOptions: UnknownClassOptions;
	// eslint-disable-next-line @typescript-eslint/no-empty-function
	constructor() {
		this.classOptions = new UnknownClassOptions();
	}
}

export type DruidSpecs = Spec.SpecBalanceDruid | Spec.SpecFeralCatDruid | Spec.SpecFeralBearDruid | Spec.SpecRestorationDruid;
export type HunterSpecs = Spec.SpecHunter;
export type MageSpecs = Spec.SpecMage;
export type PaladinSpecs = Spec.SpecHolyPaladin | Spec.SpecRetributionPaladin | Spec.SpecProtectionPaladin;
export type PriestSpecs = Spec.SpecDpsPriest | Spec.SpecHealerPriest;
export type RogueSpecs = Spec.SpecRogue;
export type ShamanSpecs = Spec.SpecElementalShaman | Spec.SpecEnhancementShaman | Spec.SpecRestorationShaman;
export type WarlockSpecs = Spec.SpecWarlock;
export type WarriorSpecs = Spec.SpecDpsWarrior | Spec.SpecProtectionWarrior;

export type ClassSpecs<T extends Class> = T extends Class.ClassDruid
	? DruidSpecs
	: T extends Class.ClassHunter
		? HunterSpecs
		: T extends Class.ClassMage
			? MageSpecs
			: T extends Class.ClassPaladin
				? PaladinSpecs
				: T extends Class.ClassPriest
					? PriestSpecs
					: T extends Class.ClassRogue
						? RogueSpecs
						: T extends Class.ClassShaman
							? ShamanSpecs
							: T extends Class.ClassWarlock
								? WarlockSpecs
								: T extends Class.ClassWarrior
									? WarriorSpecs
									: // Should never reach this case
										UnknownSpecs;

interface SpecMessageTypes {
	[Spec.SpecUnknown]: {
		class: Class.ClassUnknown;
		rotation: UnknownRotation;
		talents: UnknownTalents;
		classOptions: UnknownClassOptions;
		options: UnknownSpecOptions;
	};
	// Druid
	[Spec.SpecBalanceDruid]: {
		class: Class.ClassDruid;
		rotation: BalanceDruid_Rotation;
		talents: DruidTalents;
		classOptions: DruidOptions;
		options: BalanceDruid_Options;
	};
	[Spec.SpecFeralCatDruid]: {
		class: Class.ClassDruid;
		rotation: FeralCatDruid_Rotation;
		talents: DruidTalents;
		classOptions: DruidOptions;
		options: FeralCatDruid_Options;
	};
	[Spec.SpecFeralBearDruid]: {
		class: Class.ClassDruid;
		rotation: FeralBearDruid_Rotation;
		talents: DruidTalents;
		classOptions: DruidOptions;
		options: FeralBearDruid_Options;
	};
	[Spec.SpecRestorationDruid]: {
		class: Class.ClassDruid;
		rotation: RestorationDruid_Rotation;
		talents: DruidTalents;
		classOptions: DruidOptions;
		options: RestorationDruid_Options;
	};
	// Hunter
	[Spec.SpecHunter]: { class: Class.ClassHunter; rotation: Hunter_Rotation; talents: HunterTalents; classOptions: HunterOptions; options: Hunter_Options };
	// Mage
	[Spec.SpecMage]: { class: Class.ClassMage; rotation: Mage_Rotation; talents: MageTalents; classOptions: MageOptions; options: Mage_Options };
	// Paladin
	[Spec.SpecHolyPaladin]: {
		class: Class.ClassPaladin;
		rotation: HolyPaladin_Rotation;
		talents: PaladinTalents;
		classOptions: PaladinOptions;
		options: HolyPaladin_Options;
	};
	[Spec.SpecProtectionPaladin]: {
		class: Class.ClassPaladin;
		rotation: ProtectionPaladin_Rotation;
		talents: PaladinTalents;
		classOptions: PaladinOptions;
		options: ProtectionPaladin_Options;
	};
	[Spec.SpecRetributionPaladin]: {
		class: Class.ClassPaladin;
		rotation: RetributionPaladin_Rotation;
		talents: PaladinTalents;
		classOptions: PaladinOptions;
		options: RetributionPaladin_Options;
	};
	// Priest
	[Spec.SpecDpsPriest]: {
		class: Class.ClassPriest;
		rotation: DpsPriest_Rotation;
		talents: PriestTalents;
		classOptions: PriestOptions;
		options: DpsPriest_Options;
	};
	[Spec.SpecHealerPriest]: {
		class: Class.ClassPriest;
		rotation: HealerPriest_Rotation;
		talents: PriestTalents;
		classOptions: PriestOptions;
		options: HealerPriest_Options;
	};
	// Rogue
	[Spec.SpecRogue]: { class: Class.ClassRogue; rotation: Rogue_Rotation; talents: RogueTalents; classOptions: RogueOptions; options: Rogue_Options };
	// Shaman
	[Spec.SpecElementalShaman]: {
		class: Class.ClassShaman;
		rotation: ElementalShaman_Rotation;
		talents: ShamanTalents;
		classOptions: ShamanOptions;
		options: ElementalShaman_Options;
	};
	[Spec.SpecEnhancementShaman]: {
		class: Class.ClassShaman;
		rotation: EnhancementShaman_Rotation;
		talents: ShamanTalents;
		classOptions: ShamanOptions;
		options: EnhancementShaman_Options;
	};
	[Spec.SpecRestorationShaman]: {
		class: Class.ClassShaman;
		rotation: RestorationShaman_Rotation;
		talents: ShamanTalents;
		classOptions: ShamanOptions;
		options: RestorationShaman_Options;
	};
	// Warlock
	[Spec.SpecWarlock]: {
		class: Class.ClassWarlock;
		rotation: Warlock_Rotation;
		talents: WarlockTalents;
		classOptions: WarlockOptions;
		options: Warlock_Options;
	};
	// Warrior
	[Spec.SpecDpsWarrior]: {
		class: Class.ClassWarrior;
		rotation: DpsWarrior_Rotation;
		talents: WarriorTalents;
		classOptions: WarriorOptions;
		options: DpsWarrior_Options;
	};
	[Spec.SpecProtectionWarrior]: {
		class: Class.ClassWarrior;
		rotation: ProtectionWarrior_Rotation;
		talents: WarriorTalents;
		classOptions: WarriorOptions;
		options: ProtectionWarrior_Options;
	};
}

// An `any` spec (`0 extends 1 & T` is true only for `any`) reads as the union over every spec. Indexing with it would give `any`.
type SpecMessageType<T extends Spec, Field extends keyof SpecMessageTypes[Spec]> = SpecMessageTypes[0 extends 1 & T ? Spec : T][Field];

export type SpecClasses<T extends Spec> = SpecMessageType<T, 'class'>;
export type SpecRotation<T extends Spec> = SpecMessageType<T, 'rotation'>;
export type SpecTalents<T extends Spec> = SpecMessageType<T, 'talents'>;
export type ClassOptions<T extends Spec> = SpecMessageType<T, 'classOptions'>;
export type SpecOptions<T extends Spec> = SpecMessageType<T, 'options'>;

export type SpecTypeFunctions<SpecType extends Spec> = {
	rotationCreate: () => SpecRotation<SpecType>;
	rotationEquals: (a: SpecRotation<SpecType>, b: SpecRotation<SpecType>) => boolean;
	rotationCopy: (a: SpecRotation<SpecType>) => SpecRotation<SpecType>;
	rotationToJson: (a: SpecRotation<SpecType>) => any;
	rotationFromJson: (obj: any) => SpecRotation<SpecType>;

	talentsCreate: () => SpecTalents<SpecType>;
	talentsEquals: (a: SpecTalents<SpecType>, b: SpecTalents<SpecType>) => boolean;
	talentsCopy: (a: SpecTalents<SpecType>) => SpecTalents<SpecType>;
	talentsToJson: (a: SpecTalents<SpecType>) => any;
	talentsFromJson: (obj: any) => SpecTalents<SpecType>;

	optionsCreate: () => SpecOptions<SpecType>;
	optionsEquals: (a: SpecOptions<SpecType>, b: SpecOptions<SpecType>) => boolean;
	optionsCopy: (a: SpecOptions<SpecType>) => SpecOptions<SpecType>;
	optionsToJson: (a: SpecOptions<SpecType>) => any;
	optionsFromJson: (obj: any) => SpecOptions<SpecType>;
	optionsFromPlayer: (player: Player) => SpecOptions<SpecType>;
};
