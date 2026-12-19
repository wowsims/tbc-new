package dbc

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestItemMobTypesReadEveryEffectAndItsTriggerChain(t *testing.T) {
	const (
		undeadMask = 1 << 5
		demonMask  = 1 << 2
		beastMask  = 1 << 0

		equipSpell, procSpell, triggeredSpell, loopSpell, stunSpell = 9000001, 9000002, 9000003, 9000004, 9000005
		taggedItem, stunItem, plainItem                             = 9100001, 9100002, 9100003
	)

	previous := dbcInstance
	dbcInstance = NewDBC()
	t.Cleanup(func() { dbcInstance = previous })

	dbcInstance.Spells = map[int]Spell{
		equipSpell:     {},
		procSpell:      {Description: "Deals 3 times as much damage to Dragonkin and Naga."},
		triggeredSpell: {},
		loopSpell:      {},
		stunSpell:      {Description: "Stuns the target for 3 sec. Only works against Beasts."},
	}
	dbcInstance.SpellEffects = map[int]map[int]SpellEffect{
		equipSpell: {
			0: {EffectAura: A_MOD_MELEE_ATTACK_POWER_VERSUS, EffectMiscValues: []int{undeadMask}},
			1: {EffectAura: A_MOD_DAMAGE_DONE_CREATURE, EffectMiscValues: []int{beastMask}},
		},
		procSpell: {0: {EffectTriggerSpell: triggeredSpell}},
		triggeredSpell: {
			0: {EffectAura: A_MOD_DAMAGE_DONE_VERSUS, EffectMiscValues: []int{demonMask | undeadMask}},
			1: {EffectTriggerSpell: loopSpell},
		},
		loopSpell: {0: {EffectTriggerSpell: procSpell}},
		stunSpell: {0: {EffectAura: A_MOD_STUN}},
	}
	dbcInstance.indexSpellEffects()
	dbcInstance.ItemEffectsByParentID = map[int][]ItemEffect{
		taggedItem: {{SpellID: equipSpell}, {SpellID: procSpell}},
		stunItem:   {{SpellID: stunSpell}},
	}

	want := []proto.MobType{proto.MobType_MobTypeBeast, proto.MobType_MobTypeDemon, proto.MobType_MobTypeDragonkin, proto.MobType_MobTypeUndead}
	if got := ItemMobTypes(taggedItem); !slices.Equal(got, want) {
		t.Errorf("mob types = %v, want %v: each once, from the three versus auras and the proc spell's tooltip", got, want)
	}
	for name, itemID := range map[string]int32{"an item whose spell only works against Beasts": stunItem, "an item with no effects": plainItem} {
		if got := ItemMobTypes(itemID); len(got) != 0 {
			t.Errorf("%s got %v, want none", name, got)
		}
	}
}

func TestTooltipTargetsReadsTheNamesAfterALead(t *testing.T) {
	const (
		undead    = proto.MobType_MobTypeUndead
		demon     = proto.MobType_MobTypeDemon
		beast     = proto.MobType_MobTypeBeast
		elemental = proto.MobType_MobTypeElemental
	)
	for _, tc := range []struct {
		tooltip  string
		mobTypes []proto.MobType
	}{
		{tooltip: "Smite your target for 112 Holy damage. Damage is tripled against Undead.", mobTypes: []proto.MobType{undead}},
		{tooltip: "Increases attack power by 150 when fighting Undead and Demons.", mobTypes: []proto.MobType{undead, demon}},
		{tooltip: "If there is an elemental nearby, gain an additional 20.", mobTypes: []proto.MobType{elemental}},
		{tooltip: "Deals 2 times as much damage to Beast and Serpentine targets.", mobTypes: []proto.MobType{beast}},
		{tooltip: "Deals 3 times as much damage to Earth Elementals, Fire Elementals and Mountain Giants."},
		{tooltip: "Attacks against Undead have a chance to summon a Fire Elemental.", mobTypes: []proto.MobType{undead}},
		{tooltip: "Deals 40 Fire damage to all enemies. Transforms you into a Furbolg against your will."},
		{tooltip: "Increases damage against Demonic foes."},
		{tooltip: "Trolls and Undead take 2 times as much damage.", mobTypes: []proto.MobType{undead}},
		{tooltip: "Chance to strike back. Undead that strike you are 3 times as likely to trigger this effect.", mobTypes: []proto.MobType{undead}},
		{tooltip: "Mechanical targets take 2x damage.", mobTypes: []proto.MobType{proto.MobType_MobTypeMechanical}},
		{tooltip: "Tracks nearby creatures. Only works against Beasts."},
		{tooltip: "Undead are everywhere in the Plaguelands."},
	} {
		if got := tooltipTargets(tc.tooltip); !slices.Equal(got, tc.mobTypes) {
			t.Errorf("%q names %v, want %v", tc.tooltip, got, tc.mobTypes)
		}
	}
}
