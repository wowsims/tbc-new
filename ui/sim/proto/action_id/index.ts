import { APLActionItemSwap_SwapSet } from '@generated/proto/apl';
import { ActionID as ActionIdProto, ItemRandomSuffix, OtherAction } from '@generated/proto/common';
import { ResourceType } from '@generated/proto/spell';
import { IconData, UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';

import { CHARACTER_LEVEL } from '../../constants/mechanics';
import { CURRENT_PHASE, Phase } from '../../constants/other';
import { Database } from '../database';
import { buildWowheadTooltipDataset, wowheadEntityUrl, wowheadIconUrl, WowheadTooltipItemParams, WowheadTooltipSpellParams } from '../wowhead';

// The tag on the mana a regen boost or an energize buff adds (manaRegenBoostTag in sim/core/mana.go). It names no source.
const MANA_REGEN_BOOST_TAG = 99997;
// The tag on a leech's heal on its caster (leechHealTag in sim/core/health.go).
const LEECH_HEAL_TAG = 99996;
// The tag on a dynamically spawned add's melee attacks (dynamicAddID in sim/encounters/dynamic_adds_ai.go).
const DYNAMIC_ADD_ATTACK_TAG = 99998;

type ActionIdOptions = {
	itemId?: number;
	spellId?: number;
	otherId?: OtherAction;
	tag?: number;
	baseName?: string;
	name?: string;
	iconUrl?: string;
	randomSuffixId?: number;
	rank?: number;
	isEmptyPlaceholder?: boolean;
};

// Uniquely identifies a specific item / spell / thing in WoW. This object is immutable.
export class ActionId {
	readonly itemId: number;
	readonly randomSuffixId: number;
	readonly spellId: number;
	readonly otherId: OtherAction;
	readonly tag: number;
	readonly rank: number;

	readonly baseName: string; // The name without any tag additions.
	readonly name: string;
	readonly iconUrl: string;
	readonly spellIdTooltipOverride: number | null;
	// True when this ActionId was created via ActionId.empty() to represent an intentional
	// placeholder (e.g. "No Pet") rather than a missing/unresolved id. Suppresses the
	// "Empty action id!" error logged by toStringIgnoringTag() for accidental empties.
	private readonly isEmptyPlaceholder: boolean;

	private constructor({ itemId, spellId, otherId, tag, baseName, name, iconUrl, randomSuffixId, rank, isEmptyPlaceholder }: ActionIdOptions = {}) {
		this.itemId = itemId ?? 0;
		this.randomSuffixId = randomSuffixId ?? 0;
		this.spellId = spellId ?? 0;
		this.otherId = otherId ?? OtherAction.OtherActionNone;
		this.tag = tag ?? 0;
		this.rank = rank ?? 0;
		this.isEmptyPlaceholder = isEmptyPlaceholder ?? false;

		switch (otherId) {
			case OtherAction.OtherActionNone:
				break;
			case OtherAction.OtherActionWait:
				baseName = 'Wait';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_misc_pocketwatch_01.jpg';
				break;
			case OtherAction.OtherActionManaRegen:
				name = 'Mana Tick';
				iconUrl = resourceTypeToIcon[ResourceType.ResourceTypeMana];
				if (tag == 1) {
					name += ' (Casting)';
				} else if (tag == 2) {
					name += ' (Not Casting)';
				}
				break;
			case OtherAction.OtherActionEnergyRegen:
				baseName = 'Energy Tick';
				iconUrl = resourceTypeToIcon[ResourceType.ResourceTypeEnergy];
				break;
			case OtherAction.OtherActionFocusRegen:
				baseName = 'Focus Tick';
				iconUrl = resourceTypeToIcon[ResourceType.ResourceTypeFocus];
				break;
			case OtherAction.OtherActionManaGain:
				baseName = 'Mana Gain';
				iconUrl = resourceTypeToIcon[ResourceType.ResourceTypeMana];
				break;
			case OtherAction.OtherActionRageGain:
				baseName = 'Rage Gain';
				iconUrl = resourceTypeToIcon[ResourceType.ResourceTypeRage];
				break;
			case OtherAction.OtherActionAttack:
				name = 'Attack';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_sword_04.jpg';
				if (this.tag == 1) {
					name += ' (Main Hand)';
				} else if (this.tag == 2) {
					name += ' (Off Hand)';
				} else if (this.tag == 11815) {
					name += ' (Hand of Justice)';
				} else if (this.tag == 12281) {
					name += ' (Sword Specialization)';
				} else if (this.tag == 25584) {
					name += ' (Windfury)';
				} else if (this.tag == 20182) {
					name += ' (Reckoning)';
				} else if (this.tag == 31332) {
					name += ' (Blinkstrike)';
				} else if (this.tag == 17257) {
					name += ' (Magtheridon)';
				} else if (this.tag == 21213) {
					name += ' (Morrogrim Tidewalker)';
				} else if (this.tag == 21213 + 18943) {
					name += ' (Morrogrim Tidewalker) - Thrash';
				} else if (this.tag == 21216) {
					name += ' (Hydross the Unstable) - Frost';
				} else if (this.tag == 21216 + 1) {
					name += ' (Hydross the Unstable) - Nature';
				} else if (this.tag == 17968) {
					name += ' (Archimonde)';
				} else if (this.tag == 99999) {
					name += ' (Boss)';
				} else if (this.isAddAttack) {
					name += ' (Add)';
				} else if (this.tag == 100000) {
					name += ' (Custom Boss)';
				} else if (this.tag == 100000 + 1) {
					name += ' (Custom Boss) - Thrash';
				}
				break;
			case OtherAction.OtherActionShoot:
				name = 'Shoot';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/ability_marksmanship.jpg';
				break;
			case OtherAction.OtherActionPet:
				break;
			case OtherAction.OtherActionRefund:
				baseName = 'Refund';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_misc_coin_01.jpg';
				break;
			case OtherAction.OtherActionDamageTaken:
				baseName = 'Damage Taken';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_sword_04.jpg';
				break;
			case OtherAction.OtherActionHealingModel:
				baseName = 'Incoming HPS';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/spell_holy_renew.jpg';
				break;
			case OtherAction.OtherActionPotion:
				baseName = 'Potion';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_alchemy_elixir_04.jpg';
				break;
			case OtherAction.OtherActionResourcePotion:
				baseName = i18n.t('settings_tab.consumables.potions.resource');
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_potion_76.jpg';
				break;
			case OtherAction.OtherActionDefensivePotion:
				baseName = i18n.t('settings_tab.consumables.potions.defensive');
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_potion_69.jpg';
				break;
			case OtherAction.OtherActionOffensivePotion:
				baseName = i18n.t('settings_tab.consumables.potions.offensive');
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/large/inv_alchemy_elixir_04.jpg';
				break;
			case OtherAction.OtherActionMove:
				baseName = 'Moving';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/medium/inv_boots_cloth_03.jpg';
				break;
			case OtherAction.OtherActionPrepull:
				baseName = 'Prepull';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/medium/inv_misc_pocketwatch_02.jpg';
				break;
			case OtherAction.OtherActionEncounterStart:
				baseName = 'Encounter Start';
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/medium/achievement_faction_elders.jpg';
				break;
			case OtherAction.OtherActionItemSwap:
				baseName = 'Item Swap: ';
				if (this.tag == APLActionItemSwap_SwapSet.Main) {
					baseName += 'Main';
				} else {
					baseName += 'Swapped';
				}
				iconUrl = 'https://wow.zamimg.com/images/wow/icons/medium/ability_dualwield.jpg';
				break;
		}
		this.baseName = baseName ?? '';
		this.name = (name || baseName) ?? '';
		this.iconUrl = iconUrl ?? '';
		if (this.name) this.name += this.rank ? ` (Rank ${this.rank})` : '';
		this.spellIdTooltipOverride = this.spellTooltipOverride?.spellId || null;
	}

	anyId(): number {
		return this.itemId || this.spellId || this.otherId;
	}

	equals(other: ActionId): boolean {
		return this.equalsIgnoringTag(other) && this.tag == other.tag;
	}

	// Every field these read is readonly and set in the constructor, so the string cannot go stale.
	private cachedEqualityKey?: string;
	private cachedEqualityKeyIgnoringTag?: string;

	// A string form of exactly what equals() compares, for use as a Map/Set key. Keep in step
	// with equalsIgnoringTag below; toString() is not a substitute, as it reports only the
	// first non-zero of itemId/spellId/otherId and drops randomSuffixId.
	equalityKey(): string {
		return (this.cachedEqualityKey ??= `${this.equalityKeyIgnoringTag()}|${this.tag}`);
	}

	// equalityKey() without the tag, matching equalsIgnoringTag below.
	equalityKeyIgnoringTag(): string {
		return (this.cachedEqualityKeyIgnoringTag ??= `${this.itemId}|${this.randomSuffixId}|${this.spellId}|${this.otherId}`);
	}

	equalsIgnoringTag(other: ActionId): boolean {
		return this.itemId == other.itemId && this.randomSuffixId == other.randomSuffixId && this.spellId == other.spellId && this.otherId == other.otherId;
	}

	static makeItemUrl(id: number, randomSuffixId?: number): string {
		const url = new URL(wowheadEntityUrl('item', id));
		url.searchParams.set('level', String(CHARACTER_LEVEL));
		url.searchParams.set('rand', String(randomSuffixId || 0));
		return url.toString();
	}
	static makeSpellUrl(id: number): string {
		return wowheadEntityUrl('spell', id);
	}
	static async makeItemTooltipData(id: number, params?: Omit<WowheadTooltipItemParams, 'itemId'>) {
		return buildWowheadTooltipDataset({ itemId: id, ...params });
	}
	static async makeSpellTooltipData(id: number, params?: Omit<WowheadTooltipSpellParams, 'spellId'>) {
		return buildWowheadTooltipDataset({ spellId: id, ...params });
	}
	static makeQuestUrl(id: number): string {
		return wowheadEntityUrl('quest', id);
	}
	static makeNpcUrl(id: number): string {
		return wowheadEntityUrl('npc', id);
	}
	static makeZoneUrl(id: number): string {
		return wowheadEntityUrl('zone', id);
	}

	get isAddAttack(): boolean {
		return this.otherId === OtherAction.OtherActionAttack && this.tag === DYNAMIC_ADD_ATTACK_TAG;
	}

	// Returns an ActionId with the name and iconUrl fields filled.
	// playerIndex is the optional index of the player to whom this ID corresponds.
	async fill(playerIndex?: number): Promise<ActionId> {
		if (this.name || this.iconUrl) {
			return this;
		}

		if (this.otherId) {
			return this;
		}
		const tooltipData = await ActionId.getTooltipData(this);

		const baseName = tooltipData['name'];
		let name = baseName;

		let tag = this.tag;

		if (tag === LEECH_HEAL_TAG) {
			name += ' (Heal)';
			tag = 0;
		}

		switch (baseName) {
			case 'Minor Speed':
				name = 'Minor Run Speed (8%)';
				break;
			case 'Arcane Missiles':
				break;
			case 'Arcane Blast':
				if (tag == 1) {
					name += ' (No Stacks)';
				} else if (tag == 2) {
					name += ` (1 Stack)`;
				} else if (tag > 2) {
					name += ` (${tag - 1} Stacks)`;
				}
				break;
			case 'Hot Streak':
				if (tag) name += ' (Crits)';
				break;
			case 'Fireball':
			case 'Flamestrike':
				if (tag == 1) name += ' (Blast Wave)';
				break;
			case 'Pyroblast':
			case 'Combustion':
				if (tag) name += ' (DoT)';
				break;
			case 'Evocation':
				if (tag == 1) {
					name += ' (1 Tick)';
				} else if (tag == 2) {
					name += ' (2 Tick)';
				} else if (tag == 3) {
					name += ' (3 Tick)';
				} else if (tag == 4) {
					name += ' (4 Tick)';
				} else if (tag == 5) {
					name += ' (5 Tick)';
				}
				break;
			case 'Mind Flay':
				if (tag == 1) {
					name += ' (1 Tick)';
				} else if (tag == 2) {
					name += ' (2 Tick)';
				} else if (tag == 3) {
					name += ' (3 Tick)';
				}
				break;
			case 'Mind Sear':
				if (tag == 1) {
					name += ' (1 Tick)';
				} else if (tag == 2) {
					name += ' (2 Tick)';
				} else if (tag == 3) {
					name += ' (3 Tick)';
				} else if (tag == 77486) {
					name += ' (Mastery)';
				}

				break;
			case 'Devotion Aura':
			case 'Pain Suppression':
			case 'Curse of the Elements':
			case 'Curse of Recklessness':
			case 'Improved Seal of the Crusader':
			case 'Unleashed Rage':
				if (tag === -1) {
					name += ' (External)';
				} else {
					name += ` (Self)`;
				}
				break;
			case 'Envenom':
			case 'Eviscerate':
			case 'Rupture':
			case 'Slice and Dice':
			case 'Expose Armor':
				if (tag) name += ` (${tag} CP)`;
				break;
			case 'Crimson Tempest':
				if (tag == 7) {
					name += ' (DoT)';
				} else if (tag) {
					name += ` (${tag} CP)`;
				}
				break;
			case 'Deadly Poison VII':
			case 'Wound Poison':
			case 'Instant Poison VII':
				if (tag == 1) {
					name += ' (Shiv)';
				}
				break;
			case 'Shadow Blades':
				if (tag == 1) {
					name = 'Shadow Blade';
				} else if (tag == 2) {
					name = 'Shadow Blade Off-hand';
				}
				break;
			case 'Bladestorm':
			case 'Killing Spree':
				if (tag == 1) {
					name += ' (Main Hand)';
				} else if (tag == 2) {
					name += ' (Off Hand)';
				}
				break;
			case 'Tricks of the Trade':
				if (tag == 1) {
					name += ' (Not Self)';
				}
				break;
			case 'Mutilate':
				if (tag == 0) {
					name += ' (Cast)';
				} else if (tag == 1) {
					name += ' (Main Hand)';
				} else if (tag == 2) {
					name += ' (Off Hand)';
				}
				break;
			case 'Wind Lash':
			case 'Stormstrike':
			case 'Stormblast':
				if (tag == 0) {
					name += ' (Cast)';
				} else if (tag == 1) {
					name += ' (Main Hand)';
				} else if (tag == 2) {
					name += ' (Off Hand)';
				}
				break;
			case 'Chain Lightning':
			case 'Lightning Bolt':
			case 'Lava Burst':
				if (tag == 6) {
					name += ' (Overload)';
				} else if (tag == 7) {
					name += ' (Echo)';
				} else if (tag == 8) {
					name += ' (Echo Overload)';
				} else if (tag == 9) {
					name += ' (Mastery)';
				} else if (tag == 10) {
					name += ' (Haste)';
				} else if (tag == 11) {
					name += ' (Crit)';
				} else if (tag == 12) {
					name += ' (Agi)';
				} else if (tag) {
					name += ` (${tag} MW)`;
				}
				break;
			case 'Flame Shock':
			case 'Earth Shock':
			case 'Frost Shock':
			case 'Fire Nova':
				if (tag == 1) {
					name += ' (DoT)';
				} else if (tag == 7) {
					name += ' (Echo)';
				}
				break;
			case 'Fulmination':
				name += ` (${tag + 2})`;
				break;
			case 'Lightning Shield':
				if (tag == 1) {
					name += ' (Wasted)';
				}
				break;
			case 'Windfury Totem Effect':
				if (tag == 1) {
					name += ' (Party Weapon Buff)';
				}
				break;
			case 'Moonfire':
			case 'Sunfire':
				if (tag == 1) {
					name += ' (DoT)';
				}
				break;
			// For targetted buffs, tag is the source player's raid index or -1 if none.
			case 'Bloodlust':
			case 'Ferocious Inspiration':
			case 'Innervate':
			case 'Focus Magic':
			case 'Mana Tide Totem':
			case 'Stormlash Totem':
			case 'Unholy Frenzy':
			case 'Power Infusion':
				if (tag === MANA_REGEN_BOOST_TAG) break;
				if (tag != -1) {
					if (tag === playerIndex || playerIndex == undefined) {
						name += ` (self)`;
					} else {
						name += ` (from #${tag + 1})`;
					}
				} else {
					name += ' (raid)';
				}
				break;
			case 'Berserking':
				if (tag > 0) {
					name += ` (${10 + (tag - 1) * 5}%)`;
				}
				break;
			case 'Elemental Mastery':
				if (this.spellId === 64701) {
					name = `${name} (Buff)`;
				} else {
					name = `${name} (Instant)`;
				}
				break;
			case 'Whirlwind':
			case 'Windfury Weapon':
			case 'Enchant Weapon - Crusader':
				if (tag == 1) {
					name += ' (Main Hand)';
				} else if (tag == 2) {
					name += ' (Off Hand)';
				}
				break;
			case 'Battle Shout':
			case 'Commanding Shout':
				if (tag == 1) {
					name += ' (External)';
				} else if (tag == 3) {
					name += ' (Snapshot)';
				}
				break;
			case 'Heroic Strike':
			case 'Cleave':
			case 'Maul':
				if (tag == 1) {
					name += ' (Queue)';
				}
				break;
			case 'Sweeping Strikes':
				if (tag == 1) {
					name += ' (Normalized)';
				}
				break;
			case 'Sunder Armor':
				if (tag == 1) {
					name += ' (Devastate)';
				}
				break;
			case 'Improved Berserker Rage':
			case 'Improved Overpower':
				name += ` (${tag}/2)`;
				break;
			case 'Seed of Corruption':
				if (tag == 0) {
					name += ' (DoT)';
				} else if (tag == 1) {
					name += ' (Instant)';
				} else if (tag == 2) {
					name += ' (Explosion)';
				}
				break;
			case 'Improved Corruption and Immolate':
				if (this.spellId === 37380) {
					name = 'T4 4PC';
				} else if (this.spellId === 37384) {
					name = 'T5 4PC';
				}
				break;
			case 'Improved Shadow Bolt and Incinerate':
				if (this.spellId === 38393) {
					name = 'T6 4PC';
				}
				break;
			case 'Thunderfury':
				if (tag == 1) {
					name += ' (ST)';
				} else if (tag == 2) {
					name += ' (MT)';
				}
				break;
			case 'Devouring Plague':
				if (tag == 1) {
					name += ' (DoT)';
					break;
				} else if (tag == 2) {
					name += ' (Heal)';
					break;
				}
				if (tag == 77486) {
					name += ' (Mastery)';
					break;
				}
			case 'Shadow Word: Death':
				if (tag == 1) {
					name += ' (No Orb)';
				}
			case 'Shadowfiend':
				if (tag == 1) {
					name += ' (Mana Restore)';
				}
			case 'Steady Focus':
				if (tag == 2) {
					name += ' (pre)';
				}
				break;
			case 'Immolate':
				if (tag == 1) {
					name += ' (DoT)';
				}
				break;
			case 'Enchant Weapon - Mongoose':
				if (tag == 1) {
					name += ' (Main Hand)';
				} else if (tag == 2) {
					name += ' (Off Hand)';
				} else if (tag == 3) {
					name += ' (Spell)';
				}
				break;
			case 'Vampiric Touch':
			case 'Shadow Word: Pain':
				if (tag == 77486) {
					name += ' (Mastery)';
				}

				break;
			case 'Agony':
			case 'Unstable Affliction':
			case 'Corruption':
				if (tag == 1) {
					name += ' (Malefic)';
				}
				break;
			case 'Raptor Strike':
				if (tag == 2) {
					name += ' (Cooldown)';
				}
				break;
			case 'Drums of War':
			case 'Drums of Battle':
			case 'Drums of Restoration':
				if (CURRENT_PHASE >= Phase.Phase4) {
					name = 'Greater ' + name;
				}
				if (tag === -1) {
					name += ' (External)';
				}
				break;
			case 'Retribution Aura':
			case 'Holy Shield':
				if (tag == 2) {
					name += ' (Hit)';
				}
				break;
			case 'Dummy Spell':
				if (tag === 100000) {
					['Arcane', 'Fire', 'Frost', 'Holy', 'Shadow', 'Nature'].forEach((school, index) => {
						if (tag === 100000 + index) {
							name += ` (${school})`;
						}
					});
				}
				break;
			default: {
				const consumable = this.itemId && tag ? (await Database.get()).getConsumable(this.itemId) : undefined;
				if (tag === -1) {
					name += ' (External)';
				} else if (consumable && (tag === 1 || tag === 2)) {
					// A stone or oil is tagged by the hand it is on, and what a rune does to its user 1.
					name += !consumable.temporaryEnchant ? ' (Self)' : tag === 1 ? ' (Main Hand)' : ' (Off Hand)';
				} else if (tag && tag !== MANA_REGEN_BOOST_TAG) {
					name += ' (??)';
				}
				break;
			}
		}

		let iconUrl = ActionId.makeIconUrl(tooltipData['icon']);

		const iconOverrideId = this.spellTooltipOverride || this.spellIconOverride;
		if (iconOverrideId) {
			const overrideTooltipData = await ActionId.getTooltipData(iconOverrideId);
			iconUrl = ActionId.makeIconUrl(overrideTooltipData['icon']);
		}

		return new ActionId({
			itemId: this.itemId,
			spellId: this.spellId,
			otherId: this.otherId,
			tag: this.tag,
			baseName,
			name,
			iconUrl,
			randomSuffixId: this.randomSuffixId,
			rank: this.rank || tooltipData['rank'],
		});
	}

	toString(): string {
		return this.toStringIgnoringTag() + (this.tag ? '-' + this.tag : '');
	}

	toStringIgnoringTag(): string {
		if (this.itemId) {
			return 'item-' + this.itemId;
		} else if (this.spellId) {
			return 'spell-' + this.spellId;
		} else if (this.otherId) {
			return 'other-' + this.otherId;
		} else {
			if (!this.isEmptyPlaceholder) {
				console.error('Empty action id!');
			}
			return this.name;
		}
	}

	toProto(): ActionIdProto {
		const protoId = ActionIdProto.create({
			tag: this.tag,
		});

		if (this.itemId) {
			protoId.rawId = {
				oneofKind: 'itemId',
				itemId: this.itemId,
			};
		} else if (this.spellId) {
			protoId.rawId = {
				oneofKind: 'spellId',
				spellId: this.spellId,
			};
			protoId.rank = this.rank;
		} else if (this.otherId) {
			protoId.rawId = {
				oneofKind: 'otherId',
				otherId: this.otherId,
			};
		}

		return protoId;
	}

	toProtoString(): string {
		return ActionIdProto.toJsonString(this.toProto());
	}

	withoutTag(): ActionId {
		return new ActionId({
			itemId: this.itemId,
			spellId: this.spellId,
			otherId: this.otherId,
			baseName: this.baseName,
			iconUrl: this.iconUrl,
			randomSuffixId: this.randomSuffixId,
			rank: this.rank,
		});
	}

	withoutRank(): ActionId {
		return new ActionId({
			itemId: this.itemId,
			spellId: this.spellId,
			otherId: this.otherId,
			tag: this.tag,
			baseName: this.baseName,
			name: this.nameWithoutRank,
			iconUrl: this.iconUrl,
			randomSuffixId: this.randomSuffixId,
		});
	}

	static fromEmpty(): ActionId {
		return new ActionId();
	}

	// Use this for an INTENTIONALLY empty action id, e.g. a "None" placeholder entry in a
	// picker. Unlike fromEmpty()/an accidentally-empty ActionId, this does not log
	// 'Empty action id!' when stringified.
	static empty(name: string, iconUrl?: string): ActionId {
		return new ActionId({
			baseName: name,
			iconUrl,
			isEmptyPlaceholder: true,
		});
	}

	static fromItemId(itemId: number, tag?: number, randomSuffixId?: number): ActionId {
		return new ActionId({
			itemId,
			tag,
			randomSuffixId,
		});
	}

	static fromSpellId(spellId: number, rank = 0, tag?: number): ActionId {
		return new ActionId({ spellId, rank, tag });
	}

	static fromOtherId(otherId: OtherAction, tag?: number): ActionId {
		return new ActionId({ otherId, tag });
	}

	static fromPetName(petName: string): ActionId {
		return (
			petNameToActionId[petName] ||
			new ActionId({
				baseName: petName,
				iconUrl: petNameToIcon[petName],
			})
		);
	}

	static fromItem(item: Item): ActionId {
		return ActionId.fromItemId(item.id);
	}

	static fromRandomSuffix(item: Item, randomSuffix: ItemRandomSuffix): ActionId {
		return ActionId.fromItemId(item.id, 0, randomSuffix.id);
	}

	static fromProto(protoId: ActionIdProto): ActionId {
		if (protoId.rawId.oneofKind == 'spellId') {
			return ActionId.fromSpellId(protoId.rawId.spellId, protoId.rank, protoId.tag);
		} else if (protoId.rawId.oneofKind == 'itemId') {
			return ActionId.fromItemId(protoId.rawId.itemId, protoId.tag);
		} else if (protoId.rawId.oneofKind == 'otherId') {
			return ActionId.fromOtherId(protoId.rawId.otherId, protoId.tag);
		} else {
			return ActionId.fromEmpty();
		}
	}

	private static readonly logRegex = /{((SpellID)|(ItemID)|(OtherID)): (\d+)(, Tag: (-?\d+))?}/;
	private static readonly logRegexGlobal = new RegExp(ActionId.logRegex, 'g');
	private static fromMatch(match: RegExpMatchArray): ActionId {
		const idType = match[1];
		const id = parseInt(match[5]);
		return new ActionId({
			itemId: idType == 'ItemID' ? id : undefined,
			spellId: idType == 'SpellID' ? id : undefined,
			otherId: idType == 'OtherID' ? id : undefined,
			tag: match[7] ? parseInt(match[7]) : undefined,
		});
	}
	static fromLogString(str: string): ActionId {
		const match = str.match(ActionId.logRegex);
		if (match) {
			return ActionId.fromMatch(match);
		} else {
			console.warn('Failed to parse action id from log: ' + str);
			return ActionId.fromEmpty();
		}
	}

	static async replaceAllInString(str: string): Promise<string> {
		const matches = [...str.matchAll(ActionId.logRegexGlobal)];

		const replaceData = await Promise.all(
			matches.map(async match => {
				const actionId = ActionId.fromMatch(match);
				const filledId = await actionId.fill();
				return {
					firstIndex: match.index || 0,
					len: match[0].length,
					actionId: filledId,
				};
			}),
		);

		// Loop in reverse order so we can greedily apply the string replacements.
		for (let i = replaceData.length - 1; i >= 0; i--) {
			const data = replaceData[i];
			str = str.substring(0, data.firstIndex) + data.actionId.name + str.substring(data.firstIndex + data.len);
		}

		return str;
	}

	private static makeIconUrl(iconLabel: string): string {
		return wowheadIconUrl(iconLabel);
	}

	static async getTooltipData(actionId: ActionId): Promise<IconData> {
		if (actionId.itemId) {
			return Database.getItemIconData(actionId.itemId);
		}
		return Database.getSpellIconData(actionId.spellId);
	}

	get spellIconOverride(): ActionId | null {
		const override = spellIdIconOverrides.get(JSON.stringify({ spellId: this.spellId }));
		if (!override) return null;
		return override.itemId ? ActionId.fromItemId(override.itemId) : ActionId.fromSpellId(override.spellId!);
	}

	get spellTooltipOverride(): ActionId | null {
		const override = spellIdTooltipOverrides.get(JSON.stringify({ spellId: this.spellId, tag: this.tag }));
		if (!override) return null;
		return override.itemId ? ActionId.fromItemId(override.itemId) : ActionId.fromSpellId(override.spellId!);
	}

	get nameWithoutRank(): string {
		return this.name.replace(/ \(Rank \d+\)/g, '');
	}

	get hasRank(): boolean {
		return this.rank > 0;
	}
}

type ActionIdOverride = { itemId?: number; spellId?: number };

// Some items/spells have weird icons, so use this to show a different icon instead.
const spellIdIconOverrides: Map<string, ActionIdOverride> = new Map([
	[JSON.stringify({ spellId: 37212 }), { itemId: 29035 }], // Improved Wrath of Air Totem
	[JSON.stringify({ spellId: 37223 }), { itemId: 29040 }], // Improved Strength of Earth Totem
	[JSON.stringify({ spellId: 37447 }), { itemId: 30720 }], // Serpent-Coil Braid
]);

const spellIdTooltipOverrides: Map<string, ActionIdOverride> = new Map([
	[JSON.stringify({ spellId: 2818, tag: 2 }), { spellId: 113780 }], // Rogue - Deadly Poison - Hit

	// Off-Hand attacks
	[JSON.stringify({ spellId: 1329, tag: 2 }), { spellId: 27576 }], // Rogue - Mutilate Off-Hand
	[JSON.stringify({ spellId: 17364, tag: 2 }), { spellId: 32176 }], // Shaman - Stormstrike Off-Hand
	[JSON.stringify({ spellId: 1680, tag: 2 }), { spellId: 44949 }], // Warrior - Whirlwind Off-Hand

	// Warrior
	[JSON.stringify({ spellId: 12723, tag: 1 }), { spellId: 26654 }], // Sweeping Strikes (Normalized)
]);

export const defaultTargetIcon = 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_metamorphosis.jpg';

const petNameToActionId: Record<string, ActionId> = {
	'Ancient Guardian': ActionId.fromSpellId(86698),
	'Army of the Dead': ActionId.fromSpellId(42650),
	Bloodworm: ActionId.fromSpellId(50452),
	'Dire Beast Pet': ActionId.fromSpellId(120679),
	Stampede: ActionId.fromSpellId(121818),
	'Fallen Zandalari': ActionId.fromSpellId(138342),
	'Flame Orb': ActionId.fromSpellId(82731),
	'Frozen Orb': ActionId.fromSpellId(84721),
	Gargoyle: ActionId.fromSpellId(49206),
	Ghoul: ActionId.fromSpellId(46584),
	'Gnomish Flame Turret': ActionId.fromItemId(23841),
	'Greater Earth Elemental': ActionId.fromSpellId(2062),
	'Greater Fire Elemental': ActionId.fromSpellId(2894),
	'Primal Earth Elemental': ActionId.fromSpellId(2062),
	'Primal Fire Elemental': ActionId.fromSpellId(2894),
	'Mirror Image': ActionId.fromSpellId(55342),
	Shadowfiend: ActionId.fromSpellId(34433),
	Mindbender: ActionId.fromSpellId(123040),
	'Spirit Wolf 1': ActionId.fromSpellId(51533),
	'Spirit Wolf 2': ActionId.fromSpellId(51533),
	Valkyr: ActionId.fromSpellId(71844),
	'Tentacle of the Old Ones': ActionId.fromSpellId(107818),
	Treant: ActionId.fromSpellId(33831),
	'Water Elemental': ActionId.fromSpellId(31687),
	Felhunter: ActionId.fromSpellId(691),
	Imp: ActionId.fromSpellId(688),
	Succubus: ActionId.fromSpellId(712),
	Voidwalker: ActionId.fromSpellId(697),
	Doomguard: ActionId.fromSpellId(18540),
	Infernal: ActionId.fromSpellId(1122),
	'Fel Imp': ActionId.fromSpellId(112866),
	Shivarra: ActionId.fromSpellId(112868),
	Observer: ActionId.fromSpellId(112869),
	Voidlord: ActionId.fromSpellId(112867),
	Terrorguard: ActionId.fromSpellId(112927),
	Abyssal: ActionId.fromSpellId(112921),
	'Grimoire: Imp': ActionId.fromSpellId(111859),
	'Grimoire: Voidwalker': ActionId.fromSpellId(111895),
	'Grimoire: Felhunter': ActionId.fromSpellId(111897),
	'Grimoire: Succubus': ActionId.fromSpellId(111896),
	Felguard: ActionId.fromSpellId(30146),
	'Wild Imp': ActionId.fromSpellId(114592),
	'Grimoire: Felguard': ActionId.fromSpellId(111898),
	Wrathguard: ActionId.fromSpellId(112870),
	'Xuen, The White Tiger': ActionId.fromSpellId(123904),
	'Earth Spirit': ActionId.fromSpellId(138121),
	'Storm Spirit': ActionId.fromSpellId(138122),
	'Fire Spirit': ActionId.fromSpellId(138123),
};

// The owner's spell a pet is summoned by, for a pet the results list under that spell.
export const petNameToSummonSpell: Record<string, string> = {
	'Greater Earth Elemental': 'Earth Elemental Totem',
	'Greater Fire Elemental': 'Fire Elemental Totem',
	Shadowfiend: 'Shadowfiend',
	Treant: 'Force of Nature',
	'Water Elemental': 'Summon Water Elemental',
};

// https://wowhead.com/tbc/hunter-pets
const petNameToIcon: Record<string, string> = {
	Bat: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_bat.jpg',
	Bear: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_bear.jpg',
	'Bird of Prey': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_owl.jpg',
	Boar: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_boar.jpg',
	'Burning Treant': 'https://wow.zamimg.com/images/wow/icons/large/ability_druid_forceofnature.jpg',
	'Carrion Bird': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_vulture.jpg',
	Cat: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_cat.jpg',
	Chimaera: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_chimera.jpg',
	'Core Hound': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_corehound.jpg',
	Crab: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_crab.jpg',
	Crocolisk: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_crocolisk.jpg',
	Devilsaur: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_devilsaur.jpg',
	Dragonhawk: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_dragonhawk.jpg',
	'Fallen Zandalari': 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_animatedead.jpg',
	Felguard: 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_summonfelguard.jpg',
	Felhunter: 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_summonfelhunter.jpg',
	Infernal: 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_summoninfernal.jpg',
	Doomguard: 'https://wow.zamimg.com/images/wow/icons/large/warlock_summon_doomguard.jpg',
	'Ebon Imp': 'https://wow.zamimg.com/images/wow/icons/large/spell_nature_removecurse.jpg',
	'Fiery Imp': 'https://wow.zamimg.com/images/wow/icons/large/ability_warlock_empoweredimp.jpg',
	Gorilla: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_gorilla.jpg',
	Hyena: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_hyena.jpg',
	Imp: 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_summonimp.jpg',
	Moth: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_moth.jpg',
	'Nether Ray': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_netherray.jpg',
	Owl: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_owl.jpg',
	Raptor: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_raptor.jpg',
	Ravager: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_ravager.jpg',
	Rhino: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_rhino.jpg',
	Scorpid: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_scorpid.jpg',
	Serpent: 'https://wow.zamimg.com/images/wow/icons/medium/spell_nature_guardianward.jpg',
	Silithid: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_silithid.jpg',
	Spider: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_spider.jpg',
	'Shale Spider': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_spider.jpg',
	'Spirit Beast': 'https://wow.zamimg.com/images/wow/icons/medium/ability_druid_primalprecision.jpg',
	'Spore Bat': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_sporebat.jpg',
	Succubus: 'https://wow.zamimg.com/images/wow/icons/large/spell_shadow_summonsuccubus.jpg',
	Tallstrider: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_tallstrider.jpg',
	Thunderhawk: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_windserpent.jpg',
	Turtle: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_turtle.jpg',
	'Warp Stalker': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_warpstalker.jpg',
	Wasp: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_wasp.jpg',
	'Wind Serpent': 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_windserpent.jpg',
	Wolf: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_wolf.jpg',
	Worm: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_pet_worm.jpg',
	Fox: 'https://wow.zamimg.com/images/wow/icons/medium/inv_misc_monstertail_07.jpg',
};

export function getPetIconFromName(name: string): string | ActionId | undefined {
	return petNameToActionId[name] || petNameToIcon[name];
}

export const resourceTypeToIcon: Record<ResourceType, string> = {
	[ResourceType.ResourceTypeNone]: '',
	[ResourceType.ResourceTypeHealth]: 'https://wow.zamimg.com/images/wow/icons/medium/inv_elemental_mote_life01.jpg',
	[ResourceType.ResourceTypeMana]: 'https://wow.zamimg.com/images/wow/icons/medium/inv_elemental_mote_mana.jpg',
	[ResourceType.ResourceTypeEnergy]: 'https://wow.zamimg.com/images/wow/icons/medium/spell_shadow_shadowworddominate.jpg',
	[ResourceType.ResourceTypeRage]: 'https://wow.zamimg.com/images/wow/icons/medium/spell_misc_emotionangry.jpg',
	[ResourceType.ResourceTypeComboPoints]: 'https://wow.zamimg.com/images/wow/icons/medium/inv_mace_2h_pvp410_c_01.jpg',
	[ResourceType.ResourceTypeFocus]: 'https://wow.zamimg.com/images/wow/icons/medium/ability_hunter_focusfire.jpg',
	[ResourceType.ResourceTypeGenericResource]: 'https://wow.zamimg.com/images/wow/icons/medium/spell_holy_holybolt.jpg',
};

// Use this to connect a buff row to a cast row in the timeline view
export const buffAuraToSpellIdMap: Record<number, ActionId> = {
	34471: ActionId.fromSpellId(19574), // Bestial Wrath -> The Beast Within
	37198: ActionId.fromItemId(30447), // Blessing of Righteousness -> Tome of Fiery Redemption
};
