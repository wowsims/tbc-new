package mage

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/common"
	_ "github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func init() {
	RegisterMage()
	common.RegisterAllEffects()
}

func TestArcane(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{
		{
			Class:      proto.Class_ClassMage,
			Race:       proto.Race_RaceTroll,
			OtherRaces: []proto.Race{proto.Race_RaceOrc},
			SpecOptions: core.SpecOptionsCombo{Label: "Arcane", SpecOptions: &proto.Player_Mage{
				Mage: &proto.Mage{
					Options: &proto.Mage_Options{
						ClassOptions: &proto.MageOptions{
							DefaultMageArmor: proto.MageArmor_MageArmorMageArmor,
						},
					},
				},
			}},
			GearSet:  core.GetGearSet("../../ui/specs/mage/dps/gear_sets", "p1Arcane"),
			Talents:  "2500052300030150330125--053500031003001",
			Rotation: core.GetAplRotation("../../ui/specs/mage/dps/apls", "arcane"),
			ItemFilter: core.ItemFilter{
				WeaponTypes: []proto.WeaponType{
					proto.WeaponType_WeaponTypeDagger,
					proto.WeaponType_WeaponTypeSword,
					proto.WeaponType_WeaponTypeOffHand,
					proto.WeaponType_WeaponTypeStaff,
				},
				ArmorType: proto.ArmorType_ArmorTypeCloth,
				RangedWeaponTypes: []proto.RangedWeaponType{
					proto.RangedWeaponType_RangedWeaponTypeWand,
				},
				EnchantBlacklist: []int32{2673, 3225, 3273},
			},
		},
	}))
}

// Critical Mass adds 2% crit per point to Fire spells only.
func TestCriticalMassBonusCrit(t *testing.T) {
	spellCrit := func(talents string) (scorch, fireball, frostbolt float64) {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(
				&proto.Player{
					Class:         proto.Class_ClassMage,
					Race:          proto.Race_RaceTroll,
					TalentsString: talents,
					Equipment:     core.GetGearSet("../../ui/specs/mage/dps/gear_sets", "p1Arcane").GearSet,
					Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{
						ClassOptions: &proto.MageOptions{DefaultMageArmor: proto.MageArmor_MageArmorMageArmor},
					}}},
				},
				nil, nil, nil,
			),
			Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{RandomSeed: 100},
		}, simsignals.CreateSignals())
		sim.Reset()
		mage := sim.Raid.Parties[0].Players[0].GetCharacter()
		bonus := func(id int32) float64 {
			return mage.GetSpell(core.ActionID{SpellID: id}).BonusCritPercent
		}
		return bonus(scorchRank.SpellID), bonus(fireballRank.SpellID), bonus(frostboltRank.SpellID)
	}

	// Critical Mass is the 14th Fire talent.
	baseScorch, baseFireball, baseFrostbolt := spellCrit("")
	scorch, fireball, frostbolt := spellCrit("-0000000000000" + "3-")

	if got := scorch - baseScorch; got != 6 {
		t.Errorf("Scorch gains %v crit from Critical Mass 3/3, want 6", got)
	}
	if got := fireball - baseFireball; got != 6 {
		t.Errorf("Fireball gains %v crit from Critical Mass 3/3, want 6", got)
	}
	if got := frostbolt - baseFrostbolt; got != 0 {
		t.Errorf("Frostbolt gains %v crit from Critical Mass 3/3, want 0", got)
	}
}

// Molten Fury follows the target of each mage spell: it counts once a spell is cast at a target below 20% health.
func TestMoltenFuryFollowsTheSpellsTarget(t *testing.T) {
	encounter := core.MakeSingleTargetEncounter(0)
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassMage,
				Race:          proto.Race_RaceTroll,
				TalentsString: "-0000000000000000000" + "2",
				Equipment:     &proto.EquipmentSpec{},
				Spec:          &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
			},
			nil, nil, nil,
		),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()
	mage := sim.Raid.Parties[0].Players[0].(MageAgent).GetMage()
	if mage.Talents.MoltenFury != 2 {
		t.Fatalf("the talent string gives Molten Fury %d, want 2", mage.Talents.MoltenFury)
	}
	target := sim.Encounter.AllTargetUnits[0]
	fireBlast := mage.FireBlast
	base := fireBlast.DamageMultiplier

	fireBlast.SkipCastAndApplyEffects(sim, target)
	if got := fireBlast.DamageMultiplier / base; math.Abs(got-1) > 1e-9 {
		t.Errorf("Fire Blast at a target above 20%% deals x%v, want x1", got)
	}
	sim.AddPendingAction(&core.PendingAction{NextActionAt: sim.Duration, OnAction: func(*core.Simulation) {}})
	for !target.IsExecutePhase20() && !sim.Step() {
	}
	fireBlast.SkipCastAndApplyEffects(sim, target)
	if got := fireBlast.DamageMultiplier / base; math.Abs(got-1.2) > 1e-9 {
		t.Errorf("Fire Blast at a target below 20%% deals x%v, want x1.2", got)
	}
}
