package dbc

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Puts an empty DBC in place of the loaded one for the test.
func withEmptyDBC(t *testing.T) {
	t.Helper()
	previous := dbcInstance
	dbcInstance = NewDBC()
	t.Cleanup(func() { dbcInstance = previous })
}

func TestItemMobTypesReadEveryEffectAndItsTriggerChain(t *testing.T) {
	const (
		undeadMask = 1 << 5
		demonMask  = 1 << 2
		beastMask  = 1 << 0

		equipSpell, procSpell, triggeredSpell, loopSpell, stunSpell = 9000001, 9000002, 9000003, 9000004, 9000005
		taggedItem, stunItem, plainItem                             = 9100001, 9100002, 9100003
	)

	withEmptyDBC(t)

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

func TestItemEffectStatsCollectEveryFriendlyStatTheEffectsReach(t *testing.T) {
	const (
		caster = int(dbcenums.TARGET_UNIT_CASTER)
		enemy  = int(dbcenums.TARGET_UNIT_TARGET_ENEMY)

		foldedEquip, procBuff, useSpell, stackReward, removedAura, periodicDebuff, descRef = 9000001, 9000002, 9000003, 9000004, 9000005, 9000006, 9000007
		itemID                                                                             = 9100001
	)

	withEmptyDBC(t)

	aura := func(aura EffectAuraType, misc int, value int, target int) SpellEffect {
		return SpellEffect{EffectType: E_APPLY_AURA, EffectAura: aura, EffectMiscValues: []int{misc, 0}, EffectBasePoints: value, ImplicitTargets: []int{target, 0}}
	}
	trigger := func(effect SpellEffect, triggered int) SpellEffect {
		effect.EffectTriggerSpell = triggered
		return effect
	}
	dbcInstance.Spells = map[int]Spell{
		foldedEquip:    {ID: foldedEquip},
		procBuff:       {ID: procBuff},
		useSpell:       {ID: useSpell, Description: "Grants $9000007s1 health."},
		stackReward:    {ID: stackReward},
		removedAura:    {ID: removedAura},
		periodicDebuff: {ID: periodicDebuff},
		descRef:        {ID: descRef},
	}
	partyIntellect := aura(A_MOD_STAT, 3, 8, caster)
	partyIntellect.EffectType = E_APPLY_AREA_AURA_PARTY
	periodic := trigger(aura(A_PERIODIC_TRIGGER_SPELL, 0, 0, caster), periodicDebuff)
	periodic.EffectAuraPeriod = 10000
	removal := trigger(aura(A_DUMMY, 0, 0, caster), removedAura)
	removal.EffectType = E_REMOVE_AURA
	dbcInstance.SpellEffects = map[int]map[int]SpellEffect{
		foldedEquip: {
			0: aura(A_MOD_SHIELD_BLOCKVALUE, 0, 10, caster),
			1: trigger(aura(A_PROC_TRIGGER_SPELL, 0, 0, caster), procBuff),
		},
		procBuff: {0: aura(A_MOD_STAT, 0, 20, caster)},
		useSpell: {
			0: partyIntellect,
			1: aura(A_MOD_RANGED_ATTACK_POWER, 0, 40, enemy),
			2: aura(A_MOD_ATTACK_POWER, 0, -30, caster),
			3: trigger(aura(A_DUMMY, 0, 0, caster), stackReward),
			4: removal,
			5: periodic,
		},
		stackReward:    {0: aura(A_MOD_STAT, 4, 4, caster)},
		removedAura:    {0: aura(A_MOD_STAT, 2, 10, caster)},
		periodicDebuff: {0: aura(A_MOD_POWER_REGEN, 0, 5, enemy)},
		descRef:        {0: aura(A_MOD_INCREASE_HEALTH, 0, 300, caster)},
	}
	dbcInstance.indexSpellEffects()
	dbcInstance.ItemEffectsByParentID = map[int][]ItemEffect{itemID: {
		{SpellID: foldedEquip, TriggerType: ITEM_SPELLTRIGGER_ON_EQUIP},
		{SpellID: useSpell, TriggerType: ITEM_SPELLTRIGGER_ON_USE},
	}}

	got := ItemEffectStats(&proto.UIItem{Id: itemID})
	want := []proto.Stat{proto.Stat_StatStrength, proto.Stat_StatIntellect, proto.Stat_StatSpirit, proto.Stat_StatHealth}
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Errorf("effect stats = %v, want %v", got, want)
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
