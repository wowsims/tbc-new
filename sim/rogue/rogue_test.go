package rogue

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/common"
	_ "github.com/wowsims/tbc/sim/common" // imported to get item effects included.
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func init() {
	RegisterRogue()
	common.RegisterAllEffects()
}

func TestRogue(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{
		{
			Class:      proto.Class_ClassRogue,
			Race:       proto.Race_RaceHuman,
			OtherRaces: []proto.Race{proto.Race_RaceOrc},
			GearSet:    core.GetGearSet("../../ui/specs/rogue/dps/gear_sets", "preraid"),
			OtherGearSets: []core.GearSetCombo{
				core.GetGearSet("../../ui/specs/rogue/dps/gear_sets", "p1"),
				//core.GetGearSet("../../../ui/specs/rogue/combat/gear_sets", "p4_combat"),
			},
			Talents:     DefaultTalents,
			Consumables: DefaultConsumables,
			SpecOptions: core.SpecOptionsCombo{Label: "Rogue", SpecOptions: DefaultOptions},

			Rotation:       core.GetAplRotation("../../ui/specs/rogue/dps/apls", "swords"),
			OtherRotations: []core.RotationCombo{},
			ItemFilter: core.ItemFilter{
				ArmorType: proto.ArmorType_ArmorTypeLeather,
				WeaponTypes: []proto.WeaponType{
					proto.WeaponType_WeaponTypeDagger,
					proto.WeaponType_WeaponTypeFist,
					proto.WeaponType_WeaponTypeMace,
					proto.WeaponType_WeaponTypeSword,
				},
				HandTypes: []proto.HandType{
					proto.HandType_HandTypeMainHand,
					proto.HandType_HandTypeOffHand,
					proto.HandType_HandTypeOneHand,
				},
			},
		},
	}))
}

var DefaultOptions = &proto.Player_Rogue{
	Rogue: &proto.Rogue{
		Options: &proto.Rogue_Options{
			ClassOptions: &proto.RogueOptions{},
		},
	},
}

var DefaultTalents = "00532012502-023305200005015002321151"

var DefaultConsumables = &proto.ConsumesSpec{
	OffensivePotId: 22838, // Haste Potion
	ConjuredId:     7676,  // Thistle Tea
	FlaskId:        22854,
	FoodId:         33872,
	OhImbueId:      22054, // Deadly Poison VII
}

// Dirty Deeds follows the target of each rogue spell: it counts once a spell is cast at a target below 35% health.
func TestDirtyDeedsFollowsTheStrikesTarget(t *testing.T) {
	encounter := core.MakeSingleTargetEncounter(0)
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Name:          "Rogue",
			Race:          proto.Race_RaceHuman,
			Class:         proto.Class_ClassRogue,
			Equipment:     &proto.EquipmentSpec{},
			TalentsString: "--0000000000000" + "2",
			Spec:          DefaultOptions,
		}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	rogue := sim.Raid.Parties[0].Players[0].(RogueAgent).GetRogue()
	if rogue.Talents.DirtyDeeds != 2 {
		t.Fatalf("the talent string gives Dirty Deeds %d, want 2", rogue.Talents.DirtyDeeds)
	}
	target := sim.Encounter.AllTargetUnits[0]
	strike := rogue.SinisterStrike
	base := strike.DamageMultiplierAdditive

	strike.SkipCastAndApplyEffects(sim, target)
	if got := strike.DamageMultiplierAdditive - base; math.Abs(got) > 1e-9 {
		t.Errorf("Sinister Strike at a target above 35%% adds %v to its damage, want 0", got)
	}
	sim.AddPendingAction(&core.PendingAction{NextActionAt: sim.Duration, OnAction: func(*core.Simulation) {}})
	for !target.IsExecutePhase35() && !sim.Step() {
	}
	strike.SkipCastAndApplyEffects(sim, target)
	if got := strike.DamageMultiplierAdditive - base; math.Abs(got-0.2) > 1e-9 {
		t.Errorf("Sinister Strike at a target below 35%% adds %v to its damage, want 0.2", got)
	}
}

// Remorseless Attacks comes with a death that is the rogue's kill and adds 40% crit to the next Sinister Strike,
// Hemorrhage, Backstab, Mutilate, Ambush or Ghostly Strike, whose cast spends it. A death with no kill credit grants
// nothing, and a finisher does not spend it.
func TestRemorselessAttacksComesWithACreditedKill(t *testing.T) {
	encounter := core.MakeSingleTargetEncounter(0)
	encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Name: "Rogue", Race: proto.Race_RaceHuman, Class: proto.Class_ClassRogue,
			Equipment: &proto.EquipmentSpec{}, TalentsString: "02", Spec: DefaultOptions}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	rogue := sim.Raid.Parties[0].Players[0].(RogueAgent).GetRogue()
	if rogue.Talents.RemorselessAttacks != 2 {
		t.Fatalf("the talent string gives Remorseless Attacks %d, want 2", rogue.Talents.RemorselessAttacks)
	}
	dying := sim.Encounter.AllTargets[0]
	buff := rogue.GetAura("Remorseless")
	strike := rogue.SinisterStrike
	base := strike.BonusCritPercent

	dying.Die(sim)
	if buff.IsActive() {
		t.Error("a death with no kill credit put up Remorseless")
	}

	dying.Enable(sim)
	dying.DieBy(sim, &rogue.Unit)
	if got := strike.BonusCritPercent - base; !buff.IsActive() || buff.ActionID.SpellID != 14149 || math.Abs(got-40) > 1e-9 {
		t.Fatalf("after a credited kill Remorseless is up %t as %v and adds %v crit to Sinister Strike, want up as 14149 and 40", buff.IsActive(), buff.ActionID, got)
	}

	rogue.OnCastComplete(sim, rogue.Eviscerate)
	if !buff.IsActive() {
		t.Error("Eviscerate spent Remorseless")
	}
	rogue.OnCastComplete(sim, strike)
	if buff.IsActive() || strike.BonusCritPercent != base {
		t.Errorf("after Sinister Strike Remorseless is up %t at %v crit, want gone and %v", buff.IsActive(), strike.BonusCritPercent, base)
	}
}
