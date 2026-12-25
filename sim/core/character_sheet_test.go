package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The same table as ui/sim/player/debuff_stats.test.ts: the Go and TypeScript copies of what the
// stats panel adds for the raid's debuffs must agree.
func TestCharacterSheetDebuffStats(t *testing.T) {
	pseudo := stats.UnitStatFromPseudoStat
	stat := stats.UnitStatFromStat
	for _, tc := range []struct {
		name    string
		debuffs *proto.Debuffs
		want    map[stats.UnitStat]float64
	}{
		{"none", &proto.Debuffs{}, map[stats.UnitStat]float64{}},
		{"improved faerie fire", &proto.Debuffs{FaerieFire: proto.TristateEffect_TristateEffectImproved}, map[stats.UnitStat]float64{
			pseudo(proto.PseudoStat_PseudoStatMeleeHitPercent): 3, pseudo(proto.PseudoStat_PseudoStatRangedHitPercent): 3,
		}},
		{"regular faerie fire adds nothing", &proto.Debuffs{FaerieFire: proto.TristateEffect_TristateEffectRegular}, map[stats.UnitStat]float64{}},
		{"seal of the crusader adds nothing", &proto.Debuffs{ImprovedSealOfTheCrusader: proto.TristateEffect_TristateEffectRegular}, map[stats.UnitStat]float64{}},
		{"improved seal of the crusader", &proto.Debuffs{ImprovedSealOfTheCrusader: proto.TristateEffect_TristateEffectImproved}, map[stats.UnitStat]float64{
			pseudo(proto.PseudoStat_PseudoStatMeleeCritPercent): 3, pseudo(proto.PseudoStat_PseudoStatRangedCritPercent): 3, pseudo(proto.PseudoStat_PseudoStatSpellCritPercent): 3,
		}},
		{"expose weakness", &proto.Debuffs{ExposeWeaknessUptime: 0.9, ExposeWeaknessHunterAgility: 800}, map[stats.UnitStat]float64{
			stat(stats.AttackPower): 200, stat(stats.RangedAttackPower): 200,
		}},
		{"expose weakness without agility adds nothing", &proto.Debuffs{ExposeWeaknessUptime: 0.9}, map[stats.UnitStat]float64{}},
		{"hunter's mark", &proto.Debuffs{HuntersMark: proto.TristateEffect_TristateEffectRegular}, map[stats.UnitStat]float64{
			stat(stats.RangedAttackPower): 440,
		}},
		{"improved hunter's mark", &proto.Debuffs{HuntersMark: proto.TristateEffect_TristateEffectImproved}, map[stats.UnitStat]float64{
			stat(stats.RangedAttackPower): 440, stat(stats.AttackPower): 110,
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := CharacterSheetDebuffStats(tc.debuffs, tc.debuffs.GetExposeWeaknessHunterAgility())
			for i := range got.Stats {
				if want := tc.want[stat(stats.Stat(i))]; got.Stats[i] != want {
					t.Fatalf("%s = %v, want %v", stats.Stat(i).StatName(), got.Stats[i], want)
				}
			}
			for i := range got.PseudoStats {
				if want := tc.want[pseudo(proto.PseudoStat(i))]; got.PseudoStats[i] != want {
					t.Fatalf("%s = %v, want %v", proto.PseudoStat(i), got.PseudoStats[i], want)
				}
			}
		})
	}
}

func TestWithCharacterSheetDebuffs(t *testing.T) {
	finalStats := &proto.UnitStats{Stats: make([]float64, stats.ProtoStatsLen), PseudoStats: make([]float64, stats.PseudoStatsLen)}
	finalStats.PseudoStats[proto.PseudoStat_PseudoStatSpellCritPercent] = 20
	sheet := WithCharacterSheetDebuffs(finalStats, &proto.Debuffs{ImprovedSealOfTheCrusader: proto.TristateEffect_TristateEffectImproved}, &proto.Player{})
	if got := sheet.PseudoStats[proto.PseudoStat_PseudoStatSpellCritPercent]; got != 23 {
		t.Fatalf("spell crit %v, want 23", got)
	}
	if finalStats.PseudoStats[proto.PseudoStat_PseudoStatSpellCritPercent] != 20 {
		t.Fatal("the final stats passed in must not be modified")
	}
}

// A class that registers reports from the talent string whether the character applies Expose
// Weakness themselves. sim/hunter registers the hunter and tests its talent parsing; here a stand-in
// does, so core needs no class's talent layout.
func TestCharacterSheetExposeWeaknessAgility(t *testing.T) {
	RegisterCharacterSheetExposeWeakness(proto.Class_ClassHunter, func(talentsString string) bool { return talentsString == "takes it" })
	t.Cleanup(func() { delete(ownExposeWeaknessByClass, proto.Class_ClassHunter) })

	debuffs := &proto.Debuffs{ExposeWeaknessUptime: 1, ExposeWeaknessHunterAgility: 100}
	for _, tc := range []struct {
		name             string
		player           *proto.Player
		characterAgility float64
		want             float64
	}{
		{"a character who applies it is credited their own agility", &proto.Player{Class: proto.Class_ClassHunter, TalentsString: "takes it"}, 700, 700},
		{"one who does not is credited the configured agility", &proto.Player{Class: proto.Class_ClassHunter, TalentsString: "does not"}, 700, 100},
		{"a class that registered nothing is credited the configured agility", &proto.Player{Class: proto.Class_ClassMage, TalentsString: "takes it"}, 700, 100},
		{"unknown own agility falls back to the configured agility", &proto.Player{Class: proto.Class_ClassHunter, TalentsString: "takes it"}, 0, 100},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := CharacterSheetExposeWeaknessAgility(debuffs, tc.player, tc.characterAgility); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

// The melee crit cap the sheet shows for each hand is the room its auto's white-hit roll leaves for crit in the
// reset sim, where the raid's debuffs are up: the delta is the crit the auto rolls less that room. Parry and
// block count only from the front, and the dual wielder's miss keeps its penalty.
func TestSheetMeleeCritCapIsWhatTheWhiteHitRollLeaves(t *testing.T) {
	// Hit and crit on the off-hand auto alone, so that neither hand's cap can stand in for the other's.
	fakeRageTalents = func(character *Character) {
		character.AddStaticMod(SpellModConfig{Kind: SpellMod_BonusHit_Percent, FloatValue: 10, ProcMask: ProcMaskMeleeOHAuto})
		character.AddStaticMod(SpellModConfig{Kind: SpellMod_BonusCrit_Percent, FloatValue: 5, ProcMask: ProcMaskMeleeOHAuto})
	}
	defer func() { fakeRageTalents = nil }()

	improved := proto.TristateEffect_TristateEffectImproved
	for _, tc := range []struct {
		name    string
		inFront bool
		debuffs *proto.Debuffs
	}{
		{"behind", false, &proto.Debuffs{}},
		{"in front", true, &proto.Debuffs{}},
		{"behind with Improved Faerie Fire and Improved Seal of the Crusader", false, &proto.Debuffs{FaerieFire: improved, ImprovedSealOfTheCrusader: improved}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := fakeRageSimRequest()
			player := request.Raid.Parties[0].Players[0]
			player.InFrontOfTarget = tc.inFront
			player.BonusStats = &proto.UnitStats{Stats: stats.Stats{stats.MeleeCritRating: 10 * PhysicalCritRatingPerCritPercent}.ToProtoArray()}
			request.Raid.Debuffs = tc.debuffs
			sheet := ComputeStats(&proto.ComputeStatsRequest{Raid: request.Raid, Encounter: request.Encounter}).RaidStats.Parties[0].Players[0]

			sim := setupFakeRageSimFrom(request)
			character := sim.Raid.Parties[0].Players[0].GetCharacter()
			if !character.AutoAttacks.IsDualWielding {
				t.Fatal("the warrior does not dual wield")
			}
			table := character.AttackTables[character.CurrentTarget.UnitIndex]

			for _, hand := range []struct {
				name string
				info *proto.MeleeCritCapInfo
				auto *Spell
			}{
				{"main hand", sheet.MeleeCritCap, character.AutoAttacks.MHAuto()},
				{"off hand", sheet.OffHandMeleeCritCap, character.AutoAttacks.OHAuto()},
			} {
				info, auto := hand.info, hand.auto
				if info == nil {
					t.Fatalf("the sheet has no melee crit cap for the %s", hand.name)
				}
				miss := auto.GetPhysicalMissChance(table)
				dodge := table.Defender.GetTotalDodgeChanceAsDefender(auto, table)
				var parry, block float64
				if tc.inFront {
					parry = table.Defender.GetTotalParryChanceAsDefender(auto, table)
					block = table.Defender.GetTotalBlockChanceAsDefender(auto, table)
				}
				crit := auto.PhysicalCritChance(table)
				if crit <= 0 {
					t.Fatalf("the %s's auto rolls %v crit, want above 0 so the floor does not hide the suppression", hand.name, crit)
				}

				for _, row := range []struct {
					name      string
					got, want float64
				}{
					{"remaining hit", info.RemainingHit, 100 * miss},
					{"remaining expertise", info.RemainingExpertise, 100 * (dodge + parry)},
					{"block", info.Block, 100 * block},
					{"glancing", info.Glancing, 100 * table.BaseGlanceChance},
					{"suppression", info.Suppression, 100 * table.MeleeCritSuppression},
					{"delta", info.Delta, 100*crit - 100*(1-miss-dodge-parry-table.BaseGlanceChance-block)},
				} {
					if !WithinToleranceFloat64(row.want, row.got, 1e-9) {
						t.Errorf("%s: %s %v, want %v", hand.name, row.name, row.got, row.want)
					}
				}
			}
			if WithinToleranceFloat64(sheet.MeleeCritCap.CritCap, sheet.OffHandMeleeCritCap.CritCap, 1e-9) {
				t.Errorf("both hands have the crit cap %v, want the off hand's hit and crit in its own alone", sheet.MeleeCritCap.CritCap)
			}
		})
	}
}

// A character with no main-hand auto gets no melee crit cap.
func TestSheetHasNoMeleeCritCapWithoutMainHandAuto(t *testing.T) {
	request := fakeRageSimRequest()
	env, _, _ := NewEnvironment(request.Raid, request.Encounter, false, true)
	character := env.Raid.Parties[0].Players[0].GetCharacter()
	if character.meleeCritCapProto(character.AutoAttacks.MHAuto(), nil) == nil {
		t.Fatal("the character with a main-hand auto has no melee crit cap")
	}
	character.AutoAttacks.SetMHSpell(nil)
	if info := character.meleeCritCapProto(character.AutoAttacks.MHAuto(), nil); info != nil {
		t.Errorf("melee crit cap %v, want none without a main-hand auto", info)
	}
}
