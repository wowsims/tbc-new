package core

import (
	"fmt"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The game files' cooldown category drums and explosives share.
const explosivesSpellCategory int32 = 24

// Registers all consume-related effects to the Agent.
func applyConsumeEffects(agent Agent, partyBuffs *proto.PartyBuffs) {
	character := agent.GetCharacter()
	consumables := character.Consumables
	if consumables == nil {
		return
	}

	character.applyTemporaryEnchants(partyBuffs)
	for _, id := range character.SelectedConsumableIDs() {
		if apply, ok := consumableEffect(id); ok && character.canUse(GetConsumableByID(id)) {
			apply(agent)
		}
	}

	for _, pet := range character.Pets {
		if !pet.isGuardian {
			pet.applyPetConsumes(consumables)
		}
	}

	registerDrumsCD(agent, consumables)
}

// Whether the character has the race and the profession the consumable needs.
func (character *Character) canUse(consumable Consumable) bool {
	return (len(consumable.RaceAllowlist) == 0 || slices.Contains(consumable.RaceAllowlist, character.Race)) &&
		(consumable.RequiredProfession == proto.Profession_ProfessionUnknown || character.HasProfession(consumable.RequiredProfession))
}

// The pet's food and scrolls, which its owner's consumes name.
func (pet *Pet) applyPetConsumes(consumables *proto.ConsumesSpec) {
	if consumables.PetScrollAgi {
		pet.AddStat(stats.Agility, 20)
	}
	if consumables.PetScrollStr {
		pet.AddStat(stats.Strength, 20)
	}
	if consumables.PetFoodId != 0 {
		pet.AddStats(GetConsumableByID(consumables.PetFoodId).Stats)
	}
}

var consumableEffects = map[int32]ApplyEffect{}

// The effects built from the consumables' rows. A hand-written effect for the same id wins.
var dataDrivenConsumableEffects = map[int32]ApplyEffect{}

func consumableEffect(id int32) (ApplyEffect, bool) {
	if apply, ok := consumableEffects[id]; ok {
		return apply, true
	}
	apply, ok := dataDrivenConsumableEffects[id]
	return apply, ok
}

func HasConsumableEffect(id int32) bool {
	_, ok := consumableEffect(id)
	return ok
}

// Registers a hand-written ApplyEffect function which will be called while the consumes are applied,
// for any Agent whose ConsumesSpec names the id. It takes the place of a data-driven registration for
// the id, whichever of the two registers first.
func NewConsumableEffect(id int32, consumableEffect ApplyEffect) {
	if !consumableInDatabase(id) {
		return
	}

	if _, ok := consumableEffects[id]; ok {
		panic(fmt.Sprintf("Cannot add multiple effects for one consumable: %d, %#v", id, consumableEffect))
	}

	consumableEffects[id] = consumableEffect
}

// Registers an ApplyEffect function built from the consumable's rows, which applies unless a
// hand-written one is registered for the id.
func NewSpellDataConsumableEffect(id int32, consumableEffect ApplyEffect) {
	if !consumableInDatabase(id) {
		return
	}

	if _, ok := dataDrivenConsumableEffects[id]; ok {
		panic(fmt.Sprintf("Cannot add multiple data-driven effects for one consumable: %d, %#v", id, consumableEffect))
	}

	dataDrivenConsumableEffects[id] = consumableEffect
}

func consumableInDatabase(id int32) bool {
	return !WITH_DB || GetConsumableByID(id).Id != 0
}

// The potion the consumes pick for an APL potion placeholder (0 where they pick none), and whether
// the action is one. Consumes may be nil.
func placeholderPotionID(consumables *proto.ConsumesSpec, action proto.OtherAction) (int32, bool) {
	switch action {
	case proto.OtherAction_OtherActionPotion:
		// Rotations from before the three picks, where there was one potion.
		for _, id := range pickedPotions(consumables) {
			if id != 0 {
				return id, true
			}
		}
		return 0, true
	case proto.OtherAction_OtherActionResourcePotion:
		return consumables.GetResourcePotId(), true
	case proto.OtherAction_OtherActionDefensivePotion:
		return consumables.GetDefensivePotId(), true
	case proto.OtherAction_OtherActionOffensivePotion:
		return consumables.GetOffensivePotId(), true
	}
	return 0, false
}

func pickedPotions(consumables *proto.ConsumesSpec) [3]int32 {
	return [3]int32{consumables.GetOffensivePotId(), consumables.GetResourcePotId(), consumables.GetDefensivePotId()}
}

// Whether the consumes pick the potion for any APL potion placeholder.
func (character *Character) IsPickedPotion(itemID int32) bool {
	picked := pickedPotions(character.Consumables)
	return itemID != 0 && slices.Contains(picked[:], itemID)
}

// The character's own consumables the spec names, each once and of each exclusive group only the first, in
// the order they apply. A flask replaces both elixirs.
func (character *Character) SelectedConsumableIDs() []int32 {
	consumables := character.Consumables
	if consumables == nil {
		return nil
	}
	ids := []int32{consumables.FlaskId}
	if consumables.FlaskId == 0 {
		ids = append(ids, consumables.BattleElixirId, consumables.GuardianElixirId)
	}
	ids = append(ids, consumables.FoodId,
		consumables.MhImbueId, consumables.OhImbueId, consumables.SwapMhImbueId, consumables.SwapOhImbueId)
	ids = append(ids, consumables.ExtraIds...)
	potions := pickedPotions(consumables)
	ids = append(ids, potions[:]...)
	ids = append(ids, consumables.Potions...)
	ids = append(ids, consumables.ConjuredId)
	ids = append(ids, consumables.ConjuredItems...)
	ids = append(ids, consumables.ExplosiveId)

	var selected []int32
	var groups []string
	for _, id := range ids {
		if id == 0 || slices.Contains(selected, id) {
			continue
		}
		if group := GetConsumableByID(id).GroupKey; group != "" {
			if slices.Contains(groups, group) {
				continue
			}
			groups = append(groups, group)
		}
		selected = append(selected, id)
	}
	return selected
}

// Alchemist's Stone and its four epic versions, whose equip spell 17619 raises what healing and mana
// potions give the wearer by 40%. The items require Alchemy.
var AlchStoneItemIDs = []int32{13503, 35748, 35749, 35750, 35751}

func (character *Character) HasAlchStone() bool {
	alchStoneEquipped := false
	for _, itemID := range AlchStoneItemIDs {
		alchStoneEquipped = alchStoneEquipped || character.HasTrinketEquipped(itemID)
	}
	return character.HasProfession(proto.Profession_Alchemy) && alchStoneEquipped
}

func registerDrumsCD(agent Agent, consumables *proto.ConsumesSpec) {
	character := agent.GetCharacter()
	if consumables.DrumsId > 0 && int(consumables.DrumsId) < len(proto.Drums_value) && character.HasProfession(proto.Profession_Leatherworking) {
		config := drumsSpellConfig(character, consumables.DrumsId, false)
		config.Cast = CastConfig{
			DefaultCast: Cast{
				CastTime: TernaryDuration(consumables.DrumsId <= proto.Drums_GreaterDrumsOfWar, 0, time.Second),
				GCD:      GCDDefault,
			},
			CD: Cooldown{
				Timer:    character.NewTimer(),
				Duration: time.Minute * 2,
			},
			SharedCD: Cooldown{
				Timer:    character.GetOrInitSpellCategoryTimer(explosivesSpellCategory),
				Duration: time.Minute * 2,
			},
			ModifyCast: func(sim *Simulation, spell *Spell, cast *Cast) {
				if character.AutoAttacks.AutoSwingRanged {
					castTime := character.ApplyCastSpeedForSpell(cast.CastTime, spell)
					if sim.CurrentTime+castTime > character.AutoAttacks.NextAttackAt() {
						character.AutoAttacks.DelayRangedUntil(sim, sim.CurrentTime+castTime+1)
					}
				}
			},
		}
		spell := character.RegisterSpell(config)

		character.AddMajorCooldown(MajorCooldown{
			Spell:    spell,
			Type:     CooldownTypeDPS,
			Priority: CooldownPriorityDrums,
		})
	}
}
