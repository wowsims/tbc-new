//go:build with_db

package sim

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	sheetSword, sheetDagger, sheetFist, sheetAxe, sheetMace = 28295, 28312, 28314, 28308, 28657
	sheetShield, sheetBow                                   = 1168, 28772
	critScope, hitScope                                     = 2724, 2523
)

func sheetHands(mainHand, offHand int32, ranged *proto.ItemSpec) []*proto.ItemSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
	items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
	if ranged != nil {
		items[proto.ItemSlot_ItemSlotRanged] = ranged
	}
	return items
}

// The hit, crit and expertise the sheet shows for an auto are what its rolls read, before the target's suppression.
func checkSheetAgainstTheAutos(t *testing.T, step string, character *core.Character) {
	t.Helper()
	table := character.AttackTables[character.CurrentTarget.UnitIndex]
	sheet := character.GetPseudoStatsProto()
	autos := &character.AutoAttacks
	for _, attack := range []struct {
		name            string
		auto            *core.Spell
		worn            bool
		hit, crit       proto.PseudoStat
		expertise       proto.PseudoStat
		readsExpertise  bool
		ratingsWhenNone []proto.PseudoStat
	}{
		{"main hand", autos.MHAuto(), true, proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatMeleeCritPercent,
			proto.PseudoStat_PseudoStatExpertisePercent, true, nil},
		{"off hand", autos.OHAuto(), autos.IsDualWielding, proto.PseudoStat_PseudoStatOffHandHitPercent, proto.PseudoStat_PseudoStatOffHandCritPercent,
			proto.PseudoStat_PseudoStatOffHandExpertisePercent, true, []proto.PseudoStat{proto.PseudoStat_PseudoStatOffHandHitRating,
				proto.PseudoStat_PseudoStatOffHandCritRating, proto.PseudoStat_PseudoStatOffHandExpertiseRating}},
		{"ranged", autos.RangedAuto(), autos.AutoSwingRanged, proto.PseudoStat_PseudoStatRangedHitPercent, proto.PseudoStat_PseudoStatRangedCritPercent, 0, false, nil},
	} {
		if !attack.worn {
			for _, pseudoStat := range attack.ratingsWhenNone {
				if sheet[pseudoStat] != 0 {
					t.Errorf("%s: no %s weapon, and the sheet shows %s %v", step, attack.name, pseudoStat, sheet[pseudoStat])
				}
			}
			if attack.name == "off hand" && (sheet[attack.hit] != 0 || sheet[attack.crit] != 0 || sheet[attack.expertise] != 0) {
				t.Errorf("%s: no off hand weapon, and the sheet shows %v hit, %v crit and %v expertise", step, sheet[attack.hit], sheet[attack.crit], sheet[attack.expertise])
			}
			continue
		}
		hit, crit := attack.auto.PhysicalHitChance(table), attack.auto.PhysicalCritChance(table)
		if hit <= 0 || crit <= 0 {
			t.Fatalf("%s: the %s rolls %v hit and %v crit, want both above their floor", step, attack.name, hit, crit)
		}
		if want := 100 * (hit + table.HitSuppression); !core.WithinToleranceFloat64(want, sheet[attack.hit], 1e-9) {
			t.Errorf("%s: the sheet shows %v%% %s hit, its auto rolls %v%%", step, sheet[attack.hit], attack.name, want)
		}
		if want := 100 * (crit + table.MeleeCritSuppression); !core.WithinToleranceFloat64(want, sheet[attack.crit], 1e-9) {
			t.Errorf("%s: the sheet shows %v%% %s crit, its auto rolls %v%%", step, sheet[attack.crit], attack.name, want)
		}
		if want := 100 * attack.auto.DodgeParrySuppression(); attack.readsExpertise && !core.WithinToleranceFloat64(want, sheet[attack.expertise], 1e-9) {
			t.Errorf("%s: the sheet shows %v%% %s expertise, its auto takes off %v%%", step, sheet[attack.expertise], attack.name, want)
		}
	}
}

// Weapon talents, weapon racials, scopes and stones reach the attacks they are for on the sheet, in the set worn, in
// the swap set and back in the first one.
func TestSheetShowsWhatEachAutoRolls(t *testing.T) {
	rogue := &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}}
	warrior := &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}
	shaman := &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}
	hunter := &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}}
	retribution := &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}
	cat := &proto.Player_FeralCatDruid{FeralCatDruid: &proto.FeralCatDruid{Options: &proto.FeralCatDruid_Options{ClassOptions: &proto.DruidOptions{}}}}
	bear := &proto.Player_FeralBearDruid{FeralBearDruid: &proto.FeralBearDruid{Options: &proto.FeralBearDruid_Options{ClassOptions: &proto.DruidOptions{}}}}
	bowWith := func(enchant int32) *proto.ItemSpec { return &proto.ItemSpec{Id: sheetBow, Enchant: enchant} }
	const rogueTalents = "-023305200055010502321151" // Dagger and Fist Weapon Specialization 5/5

	for _, tc := range []struct {
		name                string
		player              *proto.Player
		worn, swapped       []*proto.ItemSpec
		mainLessOffHandCrit float64
		mainLessOffHandExp  float64
		rangedLessMeleeCrit float64 // In rating.
		rangedLessMeleeHit  float64 // In rating.
	}{
		{"a Human rogue with a dagger and a sword", &proto.Player{Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: rogue, TalentsString: rogueTalents},
			sheetHands(sheetDagger, sheetSword, nil), sheetHands(sheetSword, sheetFist, nil), 5, -1.25, 0, 0},
		{"a rogue with two daggers", &proto.Player{Class: proto.Class_ClassRogue, Race: proto.Race_RaceUndead, Spec: rogue, TalentsString: rogueTalents},
			sheetHands(sheetDagger, sheetDagger, nil), sheetHands(sheetMace, sheetSword, nil), 0, 0, 0, 0},
		{"an Orc warrior with an axe and a mace", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: warrior, TalentsString: "000000000005"},
			sheetHands(sheetAxe, sheetMace, nil), sheetHands(sheetAxe, sheetShield, nil), 5, 1.25, 0, 0},
		{"a Human warrior with a mace and an axe", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceHuman, Spec: warrior, TalentsString: "000000000005"},
			sheetHands(sheetMace, sheetAxe, nil), sheetHands(sheetAxe, sheetMace, nil), -5, 1.25, 0, 0},
		{"a warrior with a shield", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceHuman, Spec: warrior},
			sheetHands(sheetSword, sheetShield, nil), sheetHands(sheetDagger, sheetSword, nil), 0, 0, 0, 0},
		{"a shaman with Thundering Strikes", &proto.Player{Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: shaman, TalentsString: "-500502210501133531151"},
			sheetHands(sheetAxe, sheetMace, nil), sheetHands(sheetMace, sheetMace, nil), 0, 1.25, 0, 0},
		{"a Troll hunter with a crit scope, Lethal Shots and a stone on each weapon", &proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceTroll, Spec: hunter, TalentsString: "-05",
			Consumables: &proto.ConsumesSpec{MhImbueId: core.AdamantiteSharpeningStoneID, OhImbueId: core.AdamantiteWeightstoneID}},
			sheetHands(sheetSword, sheetMace, bowWith(critScope)), sheetHands(sheetMace, sheetSword, bowWith(critScope)), 0, 0, 28 - 14, 0},
		{"a Draenei hunter with a hit scope", &proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceDraenei, Spec: hunter},
			sheetHands(sheetSword, sheetSword, bowWith(hitScope)), sheetHands(sheetSword, 0, bowWith(hitScope)), 0, 0, 0, 30},
		{"a Draenei paladin", &proto.Player{Class: proto.Class_ClassPaladin, Race: proto.Race_RaceDraenei, Spec: retribution},
			sheetHands(sheetSword, sheetShield, nil), sheetHands(sheetMace, 0, nil), 0, 0, 0, 0},
		{"a cat", &proto.Player{Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: cat, TalentsString: "-503032132322105301251-05503301"},
			sheetHands(sheetMace, 0, nil), sheetHands(sheetDagger, 0, nil), 0, 0, 0, 0},
		{"a bear", &proto.Player{Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: bear, TalentsString: "-503032132322105301251-05503301"},
			sheetHands(sheetMace, 0, nil), sheetHands(sheetDagger, 0, nil), 0, 0, 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			player := tc.player
			player.Equipment = &proto.EquipmentSpec{Items: tc.worn}
			player.EnableItemSwap, player.ItemSwap = true, &proto.ItemSwap{Items: tc.swapped}
			player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
			player.BonusStats = &proto.UnitStats{Stats: stats.Stats{stats.MeleeHitRating: 80, stats.MeleeCritRating: 220, stats.ExpertiseRating: 30}.ToProtoArray()}
			encounter := &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}}
			raid := core.SinglePlayerRaidProto(player, nil, nil, nil)

			computed := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: encounter})
			if computed.ErrorResult != "" {
				t.Fatal(computed.ErrorResult)
			}
			sheet := computed.RaidStats.Parties[0].Players[0].FinalStats.PseudoStats

			sim := core.NewSim(&proto.RaidSimRequest{Raid: raid, Encounter: encounter, SimOptions: &proto.SimOptions{Iterations: 1}}, simsignals.CreateSignals())
			sim.Reset()
			character := sim.Raid.Parties[0].Players[0].GetCharacter()
			live := character.GetPseudoStatsProto()
			for _, pseudoStat := range []proto.PseudoStat{proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatMeleeCritPercent, proto.PseudoStat_PseudoStatRangedHitPercent, proto.PseudoStat_PseudoStatRangedCritPercent} {
				if !core.WithinToleranceFloat64(live[pseudoStat], sheet[pseudoStat], 1e-9) {
					t.Errorf("the stats sheet shows %s %v, the fight starts with %v", pseudoStat, sheet[pseudoStat], live[pseudoStat])
				}
			}
			for pseudoStat := proto.PseudoStat_PseudoStatExpertisePercent; pseudoStat <= proto.PseudoStat_PseudoStatOffHandExpertiseRating; pseudoStat++ {
				if !core.WithinToleranceFloat64(live[pseudoStat], sheet[pseudoStat], 1e-9) {
					t.Errorf("the stats sheet shows %s %v, the fight starts with %v", pseudoStat, sheet[pseudoStat], live[pseudoStat])
				}
			}

			if character.AutoAttacks.IsDualWielding {
				if got := sheet[proto.PseudoStat_PseudoStatMeleeCritPercent] - sheet[proto.PseudoStat_PseudoStatOffHandCritPercent]; !core.WithinToleranceFloat64(tc.mainLessOffHandCrit, got, 1e-9) {
					t.Errorf("the main hand shows %v%% more crit than the off hand, want %v%%", got, tc.mainLessOffHandCrit)
				}
				if got := sheet[proto.PseudoStat_PseudoStatExpertisePercent] - sheet[proto.PseudoStat_PseudoStatOffHandExpertisePercent]; !core.WithinToleranceFloat64(tc.mainLessOffHandExp, got, 1e-9) {
					t.Errorf("the main hand shows %v%% more expertise than the off hand, want %v%%", got, tc.mainLessOffHandExp)
				}
				for _, pair := range [][2]proto.PseudoStat{
					{proto.PseudoStat_PseudoStatMainHandHitRating, proto.PseudoStat_PseudoStatOffHandHitRating},
					{proto.PseudoStat_PseudoStatMainHandCritRating, proto.PseudoStat_PseudoStatOffHandCritRating},
					{proto.PseudoStat_PseudoStatMainHandExpertiseRating, proto.PseudoStat_PseudoStatOffHandExpertiseRating},
				} {
					if sheet[pair[0]] != sheet[pair[1]] {
						t.Errorf("%s is %v and %s %v, want the one rating in both hands", pair[0], sheet[pair[0]], pair[1], sheet[pair[1]])
					}
				}
			}
			if got := sheet[proto.PseudoStat_PseudoStatRangedCritRating] - sheet[proto.PseudoStat_PseudoStatMainHandCritRating]; !core.WithinToleranceFloat64(tc.rangedLessMeleeCrit, got, 1e-9) {
				t.Errorf("the ranged crit rating is %v above the melee one, want %v", got, tc.rangedLessMeleeCrit)
			}
			if got := sheet[proto.PseudoStat_PseudoStatRangedHitRating] - sheet[proto.PseudoStat_PseudoStatMainHandHitRating]; !core.WithinToleranceFloat64(tc.rangedLessMeleeHit, got, 1e-9) {
				t.Errorf("the ranged hit rating is %v above the melee one, want %v", got, tc.rangedLessMeleeHit)
			}

			checkSheetAgainstTheAutos(t, "at the start", character)
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			checkSheetAgainstTheAutos(t, "swapped", character)
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			checkSheetAgainstTheAutos(t, "swapped back", character)
			if back := character.GetPseudoStatsProto(); !slices.EqualFunc(live, back, func(a, b float64) bool { return core.WithinToleranceFloat64(a, b, 1e-9) }) {
				t.Errorf("a swap there and back changes the sheet from %v to %v", live, back)
			}
		})
	}
}

// What a racial gives as a percent or as expertise points is no rating: a Draenei's hit and a Human's expertise leave
// the ratings alone.
func TestSheetRatingsLeaveOutRacials(t *testing.T) {
	sheetOf := func(race proto.Race) []float64 {
		player := &proto.Player{Class: proto.Class_ClassWarrior, Race: race, Equipment: &proto.EquipmentSpec{Items: sheetHands(sheetSword, sheetSword, nil)}, Rotation: &proto.APLRotation{},
			Spec:       &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
			BonusStats: &proto.UnitStats{Stats: stats.Stats{stats.MeleeHitRating: 80, stats.ExpertiseRating: 30}.ToProtoArray()}}
		result := core.ComputeStats(&proto.ComputeStatsRequest{Raid: core.SinglePlayerRaidProto(player, nil, nil, nil), Encounter: core.MakeSingleTargetEncounter(0)})
		if result.ErrorResult != "" {
			t.Fatal(result.ErrorResult)
		}
		return result.RaidStats.Parties[0].Players[0].FinalStats.PseudoStats
	}
	undead, draenei, human := sheetOf(proto.Race_RaceUndead), sheetOf(proto.Race_RaceDraenei), sheetOf(proto.Race_RaceHuman)
	for _, tc := range []struct {
		name            string
		sheet           []float64
		percent, rating proto.PseudoStat
		want            float64
	}{
		{"a Draenei's hit", draenei, proto.PseudoStat_PseudoStatMeleeHitPercent, proto.PseudoStat_PseudoStatMainHandHitRating, 1},
		{"a Draenei's off hand hit", draenei, proto.PseudoStat_PseudoStatOffHandHitPercent, proto.PseudoStat_PseudoStatOffHandHitRating, 1},
		{"a Human's expertise", human, proto.PseudoStat_PseudoStatExpertisePercent, proto.PseudoStat_PseudoStatMainHandExpertiseRating, 1.25},
		{"a Human's off hand expertise", human, proto.PseudoStat_PseudoStatOffHandExpertisePercent, proto.PseudoStat_PseudoStatOffHandExpertiseRating, 1.25},
	} {
		if got := tc.sheet[tc.percent] - undead[tc.percent]; !core.WithinToleranceFloat64(tc.want, got, 1e-9) {
			t.Errorf("%s: %v%% over an Undead's, want %v%%", tc.name, got, tc.want)
		}
		if !core.WithinToleranceFloat64(undead[tc.rating], tc.sheet[tc.rating], 1e-9) || undead[tc.rating] <= 0 {
			t.Errorf("%s: the rating is %v, want an Undead's %v", tc.name, tc.sheet[tc.rating], undead[tc.rating])
		}
	}
}

// A scope and the other enchants registered by hand count while the weapon that carries them is worn, on the stats sheet,
// at the start, after a swap, after swapping back and in the next iteration.
func TestEnchantsFollowTheItemSwap(t *testing.T) {
	const deathfrost, demonslaying, shieldSpike = 3273, 912, 2714
	hunter := &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}}
	warrior := &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}
	bow := func(enchant int32) []*proto.ItemSpec {
		return sheetHands(sheetSword, sheetSword, &proto.ItemSpec{Id: sheetBow, Enchant: enchant})
	}
	hands := func(mainHandEnchant, offHand, offHandEnchant int32) []*proto.ItemSpec {
		items := sheetHands(sheetSword, offHand, nil)
		items[proto.ItemSlot_ItemSlotMainHand].Enchant, items[proto.ItemSlot_ItemSlotOffHand].Enchant = mainHandEnchant, offHandEnchant
		return items
	}
	ratingOver := func(ranged, melee proto.PseudoStat, rating float64) func(*core.Character) bool {
		return func(character *core.Character) bool {
			sheet := character.GetPseudoStatsProto()
			return core.WithinToleranceFloat64(rating, sheet[ranged]-sheet[melee], 1e-9)
		}
	}
	hit := ratingOver(proto.PseudoStat_PseudoStatRangedHitRating, proto.PseudoStat_PseudoStatMainHandHitRating, 30)
	crit := ratingOver(proto.PseudoStat_PseudoStatRangedCritRating, proto.PseudoStat_PseudoStatMainHandCritRating, 28)
	auras := func(labels ...string) func(*core.Character) bool {
		return func(character *core.Character) bool {
			active := 0
			for _, label := range labels {
				if character.GetAura(label).IsActive() {
					active++
				}
			}
			if active != 0 && active != len(labels) {
				t.Errorf("%d of the auras %v are up", active, labels)
			}
			return active != 0
		}
	}

	for _, enchant := range []struct {
		name          string
		player        *proto.Player
		without, with []*proto.ItemSpec
		counts        func(*core.Character) bool
		onSheet       bool
	}{
		{"hit scope", &proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: hunter}, bow(0), bow(hitScope), hit, true},
		{"crit scope", &proto.Player{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: hunter}, bow(0), bow(critScope), crit, true},
		{"Deathfrost", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: warrior}, hands(0, sheetSword, 0), hands(deathfrost, sheetSword, 0),
			auras("Enchant Weapon - Deathfrost (Melee)", "Enchant Weapon - Deathfrost (Spell)"), false},
		{"Demonslaying", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: warrior}, hands(0, sheetSword, 0), hands(0, sheetSword, demonslaying),
			auras("Enchant Weapon - Demonslaying"), false},
		{"Felsteel Shield Spike", &proto.Player{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: warrior}, hands(0, sheetShield, 0), hands(0, sheetShield, shieldSpike),
			auras("Felsteel Shield Spike"), false},
	} {
		for _, set := range []struct {
			name              string
			worn, swapped     []*proto.ItemSpec
			atStart, afterOne bool
		}{
			{"in the main set only", enchant.with, enchant.without, true, false},
			{"in the swap set only", enchant.without, enchant.with, false, true},
			{"in both sets", enchant.with, enchant.with, true, true},
		} {
			t.Run(enchant.name+" "+set.name, func(t *testing.T) {
				player := enchant.player
				player.Equipment = &proto.EquipmentSpec{Items: set.worn}
				player.EnableItemSwap, player.ItemSwap = true, &proto.ItemSwap{Items: set.swapped}
				player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
				raid := core.SinglePlayerRaidProto(player, nil, nil, nil)
				encounter := &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}}
				sim := core.NewSim(&proto.RaidSimRequest{Raid: raid, Encounter: encounter, SimOptions: &proto.SimOptions{Iterations: 1}}, simsignals.CreateSignals())
				sim.Reset()
				character := sim.Raid.Parties[0].Players[0].GetCharacter()

				check := func(step string, want bool) {
					t.Helper()
					if got := enchant.counts(character); got != want {
						t.Errorf("%s: counts %v, want %v", step, got, want)
					}
					if enchant.onSheet {
						checkSheetPercentsOfTheRangedAuto(t, step, character)
					}
				}
				check("at the start", set.atStart)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				check("swapped", set.afterOne)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
				check("swapped back", set.atStart)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				sim.Cleanup()
				sim.Reset()
				check("next iteration", set.atStart)

				if enchant.onSheet {
					// Gear states the scope's rating on the sheet's Gear line.
					sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: encounter}).RaidStats.Parties[0].Players[0]
					for name, stage := range map[string]*proto.UnitStats{"gear": sheet.GearStats, "final": sheet.FinalStats} {
						hitOver := stage.PseudoStats[proto.PseudoStat_PseudoStatRangedHitRating] - stage.PseudoStats[proto.PseudoStat_PseudoStatMainHandHitRating]
						critOver := stage.PseudoStats[proto.PseudoStat_PseudoStatRangedCritRating] - stage.PseudoStats[proto.PseudoStat_PseudoStatMainHandCritRating]
						if got := hitOver+critOver > 1; got != set.atStart {
							t.Errorf("the %s stage counts the scope %v, want %v", name, got, set.atStart)
						}
					}
				}
			})
		}
	}
}

func checkSheetPercentsOfTheRangedAuto(t *testing.T, step string, character *core.Character) {
	t.Helper()
	sheet, auto := character.GetPseudoStatsProto(), character.AutoAttacks.RangedAuto()
	for _, row := range []struct {
		name        string
		shown, roll float64
	}{
		{"hit", sheet[proto.PseudoStat_PseudoStatRangedHitPercent], character.GetStat(stats.PhysicalHitPercent) + character.GetStat(stats.RangedHitPercent) + auto.BonusHitPercent},
		{"crit", sheet[proto.PseudoStat_PseudoStatRangedCritPercent], character.GetStat(stats.PhysicalCritPercent) + character.GetStat(stats.RangedCritPercent) + auto.BonusCritPercent},
	} {
		if !core.WithinToleranceFloat64(row.roll, row.shown, 1e-9) {
			t.Errorf("%s: the sheet shows %v%% ranged %s, the auto rolls with %v%%", step, row.shown, row.name, row.roll)
		}
	}
}
