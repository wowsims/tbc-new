package dps

import (
	"math"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A Fury warrior with no rotation and no auto attacks against a target of each mob type in order,
// with the given attack power against Humanoids.
func versusCleaveSim(mobTypes []proto.MobType, humanoidAttackPower float64) (*core.Simulation, *DpsWarrior) {
	encounter := &proto.Encounter{Duration: 180}
	for _, mobType := range mobTypes {
		target := core.FreshDefaultTargetConfig()
		target.MobType = mobType
		encounter.Targets = append(encounter.Targets, target)
	}
	player := &proto.Player{
		Name:          "Versus",
		Race:          proto.Race_RaceOrc,
		Class:         proto.Class_ClassWarrior,
		Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet,
		TalentsString: DefaultFuryTalents,
		Spec:          DefaultOptions,
		Rotation:      &proto.APLRotation{},
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	war := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	war.AutoAttacks.CancelAutoSwing(sim)
	war.AddMobTypeBonusStats(core.ActionID{ItemID: 1}, stats.Stats{stats.AttackPower: humanoidAttackPower}, proto.MobType_MobTypeHumanoid)
	return sim, war
}

// Whirlwind and Cleave read attack power once, on their first target, and each target's hit takes its
// own attack power against its mob type. With the same seed, a Humanoid second takes the same damage
// after a Beast as after another Humanoid, which pins the damage each point adds.
func TestCleavesTakeEachTargetsOwnVersusAttackPower(t *testing.T) {
	humanoid, beast := proto.MobType_MobTypeHumanoid, proto.MobType_MobTypeBeast
	for _, c := range []struct {
		name  string
		spell core.ActionID
	}{
		{"Whirlwind", core.ActionID{SpellID: 1680, Tag: 1}},
		{"Whirlwind's off-hand strike", core.ActionID{SpellID: 1680, Tag: 2}},
		{"Cleave", core.ActionID{SpellID: 25231}},
	} {
		damage := func(mobTypes []proto.MobType, humanoidAttackPower float64) []float64 {
			sim, war := versusCleaveSim(mobTypes, humanoidAttackPower)
			spell := war.GetSpell(c.spell)
			if spell == nil {
				t.Fatalf("the warrior has no %s", c.name)
			}
			for range 50 {
				spell.SkipCastAndApplyEffects(sim, sim.Encounter.ActiveTargetUnits[0])
			}
			var dealt []float64
			for _, target := range sim.Encounter.ActiveTargetUnits {
				dealt = append(dealt, spell.SpellMetrics[target.UnitIndex].TotalDamage)
			}
			return dealt
		}
		readOnBeast, readOnHumanoid := damage([]proto.MobType{beast, humanoid}, 300)[1], damage([]proto.MobType{humanoid, humanoid}, 300)[1]
		if math.Abs(readOnBeast-readOnHumanoid) > 1e-9*readOnHumanoid {
			t.Errorf("%s dealt the second Humanoid %.6f after a Beast, want the %.6f it takes after a Humanoid", c.name, readOnBeast, readOnHumanoid)
		}
		for _, mobTypes := range [][]proto.MobType{{humanoid, beast}, {beast, humanoid}} {
			without, with := damage(mobTypes, 0), damage(mobTypes, 300)
			for i, mobType := range mobTypes {
				if without[i] == 0 {
					t.Fatalf("%s on %v dealt no damage to its %v target, so the check proves nothing", c.name, mobTypes, mobType)
				}
				if mobType == beast && math.Abs(with[i]-without[i]) > 1e-6*without[i] {
					t.Errorf("%s on %v dealt the Beast %.4f with attack power against Humanoids, want its %.4f without", c.name, mobTypes, with[i], without[i])
				}
				if mobType == humanoid && with[i] <= without[i] {
					t.Errorf("%s on %v dealt the Humanoid %.4f with attack power against Humanoids, want above its %.4f without", c.name, mobTypes, with[i], without[i])
				}
			}
		}
	}
}

// Mark of the Champion's bonus against Undead and Demons comes from its database entry, both marks worn:
// 23206 gives 150 melee and ranged attack power (29112), 23207 85 spell damage (29113). The sheet lists
// each mark's share against both mob types under the item, and the attack table against an Undead
// target holds their sum.
func TestMarkOfTheChampionIsAVersusSourceFromItsData(t *testing.T) {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotTrinket2+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotTrinket1] = &proto.ItemSpec{Id: 23206}
	items[proto.ItemSlot_ItemSlotTrinket2] = &proto.ItemSpec{Id: 23207}
	player := &proto.Player{Name: "Champion", Race: proto.Race_RaceHuman, Class: proto.Class_ClassWarrior,
		Equipment: &proto.EquipmentSpec{Items: items}, Spec: DefaultOptions, Rotation: &proto.APLRotation{}}
	raid := core.SinglePlayerRaidProto(player, &proto.PartyBuffs{}, nil, nil)
	encounter := func(mobType proto.MobType) *proto.Encounter {
		return &proto.Encounter{Targets: []*proto.Target{{Name: "target", Level: 73, MobType: mobType}}, Duration: 180}
	}
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: encounter(proto.MobType_MobTypeMechanical)})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}

	physical := stats.Stats{stats.AttackPower: 150, stats.RangedAttackPower: 150}
	spell := stats.Stats{stats.SpellDamage: 85}
	want := physical.Add(spell)
	var got []proto.MobType
	for _, bonus := range sheet.RaidStats.Parties[0].Players[0].MobTypeBonuses {
		got = append(got, bonus.MobType)
		if stats.FromProtoMap(bonus.Stats) != want || len(bonus.Sources) != 2 ||
			core.ProtoToActionID(bonus.Sources[0].ActionId) != (core.ActionID{ItemID: 23206}) || stats.FromProtoMap(bonus.Sources[0].Stats) != physical ||
			core.ProtoToActionID(bonus.Sources[1].ActionId) != (core.ActionID{ItemID: 23207}) || stats.FromProtoMap(bonus.Sources[1].Stats) != spell {
			t.Errorf("against %v the sheet lists %v, want %v from 23206 and %v from 23207", bonus.MobType, bonus, physical, spell)
		}
	}
	if wantTypes := []proto.MobType{proto.MobType_MobTypeDemon, proto.MobType_MobTypeUndead}; !slices.Equal(got, wantTypes) {
		t.Errorf("the sheet lists bonuses against %v, want %v", got, wantTypes)
	}

	for _, c := range []struct {
		mobType proto.MobType
		want    stats.Stats
	}{
		{proto.MobType_MobTypeUndead, want},
		{proto.MobType_MobTypeHumanoid, stats.Stats{}},
	} {
		sim := core.NewSim(&proto.RaidSimRequest{Raid: raid, Encounter: encounter(c.mobType), SimOptions: &proto.SimOptions{RandomSeed: 1}}, simsignals.CreateSignals())
		sim.Reset()
		character := sim.Raid.Parties[0].Players[0].GetCharacter()
		if got := character.AttackTables[character.CurrentTarget.UnitIndex].VersusStats; got != c.want {
			t.Errorf("against a %v target the attack table holds %v, want %v", c.mobType, got, c.want)
		}
	}
}

// A Fury warrior in the p1 gear with the main hand enchanted and the off hand not.
func versusEnchantPlayer(enchant int32) *proto.Player {
	gear := core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet
	gear.Items[proto.ItemSlot_ItemSlotMainHand].Enchant = enchant
	gear.Items[proto.ItemSlot_ItemSlotOffHand].Enchant = 0
	return &proto.Player{Name: "Slayer", Race: proto.Race_RaceHuman, Class: proto.Class_ClassWarrior, Equipment: gear,
		TalentsString: DefaultFuryTalents, Spec: DefaultOptions, Rotation: &proto.APLRotation{}}
}

// That warrior against one target of the mob type, reset.
func versusEnchantSim(enchant int32, mobType proto.MobType) (*core.Simulation, *DpsWarrior) {
	target := core.FreshDefaultTargetConfig()
	target.MobType = mobType
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(versusEnchantPlayer(enchant), &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{target}},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*DpsWarrior)
}

// That warrior's stats sheet against a Mechanical target.
func versusEnchantSheet(t *testing.T, enchant int32) *proto.PlayerStats {
	t.Helper()
	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(versusEnchantPlayer(enchant), &proto.PartyBuffs{}, nil, nil),
		Encounter: &proto.Encounter{Targets: []*proto.Target{core.FreshDefaultTargetConfig()}, Duration: 180}})
	if sheet.ErrorResult != "" {
		t.Fatal(sheet.ErrorResult)
	}
	return sheet.RaidStats.Parties[0].Players[0]
}

// Enchant Weapon - Lesser Beastslayer 853 adds 6 damage done against Beasts (13650, aura 59), to white
// swings and weapon specials alike, and nothing against other targets. The sheet lists it under 13650.
func TestLesserBeastslayerAddsDamageAgainstBeasts(t *testing.T) {
	for _, c := range []struct {
		mobType proto.MobType
		want    float64
	}{
		{proto.MobType_MobTypeBeast, 6},
		{proto.MobType_MobTypeDemon, 0},
	} {
		sim, war := versusEnchantSim(853, c.mobType)
		table := war.AttackTables[sim.Encounter.ActiveTargetUnits[0].UnitIndex]
		if got, want := table.VersusStats, (stats.Stats{stats.PhysicalDamage: c.want, stats.SpellDamage: c.want}); got != want {
			t.Errorf("against a %v the attack table holds %v, want %v", c.mobType, got, want)
		}
		for name, spell := range map[string]*core.Spell{
			"a main-hand swing":  war.AutoAttacks.MHAuto(),
			"an off-hand swing":  war.AutoAttacks.OHAuto(),
			"Whirlwind's strike": war.GetSpell(core.ActionID{SpellID: 1680, Tag: 1}),
		} {
			if got, want := spell.BonusDamage(table), war.GetStat(stats.PhysicalDamage)+c.want; got != want {
				t.Errorf("%s at a %v adds %v damage, want %v", name, c.mobType, got, want)
			}
		}
	}

	bonuses := versusEnchantSheet(t, 853).MobTypeBonuses
	if len(bonuses) != 1 || bonuses[0].MobType != proto.MobType_MobTypeBeast || len(bonuses[0].Sources) != 1 ||
		core.ProtoToActionID(bonuses[0].Sources[0].ActionId) != (core.ActionID{SpellID: 13650}) ||
		stats.FromProtoMap(bonuses[0].Stats) != (stats.Stats{stats.PhysicalDamage: 6, stats.SpellDamage: 6}) {
		t.Errorf("the sheet lists %v, want 6 damage against Beasts from 13650 alone", bonuses)
	}
}

// Enchant Weapon - Demonslaying 912 casts Smite Demon 13907 off the enchanted hand's hits on a Demon and
// never off hits on anything else; the sheet lists it as a proc against Demons alone.
func TestDemonslayingProcsOnlyOnDemons(t *testing.T) {
	for _, c := range []struct {
		mobType proto.MobType
		procs   bool
	}{
		{proto.MobType_MobTypeDemon, true},
		{proto.MobType_MobTypeUndead, false},
	} {
		sim, war := versusEnchantSim(912, c.mobType)
		target := sim.Encounter.ActiveTargetUnits[0]
		for range 2000 {
			war.AutoAttacks.MHAuto().SkipCastAndApplyEffects(sim, target)
		}
		smiteDemon := war.GetSpell(core.ActionID{SpellID: 13907})
		if smiteDemon == nil {
			t.Fatal("the warrior has no Smite Demon")
		}
		if casts := smiteDemon.SpellMetrics[target.UnitIndex].Casts; (casts > 0) != c.procs {
			t.Errorf("2000 main-hand swings at a %v cast Smite Demon %d times, want some: %v", c.mobType, casts, c.procs)
		}
	}

	effects := versusEnchantSheet(t, 912).VersusEffects
	if len(effects) != 1 || effects[0].Kind != proto.VersusEffectKind_VersusEffectKindProcOnly ||
		core.ProtoToActionID(effects[0].Source) != (core.ActionID{SpellID: 13907}) || !slices.Equal(effects[0].MobTypes, []proto.MobType{proto.MobType_MobTypeDemon}) {
		t.Errorf("the sheet lists %v, want Smite Demon's proc against Demons alone", effects)
	}
}
