//go:build with_db

package sim

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/sim/paladin"
)

// A conjured item waits for its category's cooldown, and for its own where that is longer.
func TestConjuredItemCooldowns(t *testing.T) {
	const flameCap = 22788
	for _, id := range []int32{flameCap, nightmareSeed, demonicRune, thistleTea} {
		player := warriorPlayer()
		if id == thistleTea {
			player = &proto.Player{
				Class: proto.Class_ClassRogue, Race: proto.Race_RaceOrc,
				Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}},
			}
		}
		player.Consumables = &proto.ConsumesSpec{ConjuredId: id, ConjuredItems: []int32{id}}
		_, character := newGearFight(player, nil, nil)

		item, spell := core.GetConsumableByID(id), character.GetSpell(core.ActionID{ItemID: id})
		if want := item.CategoryCooldownDuration; spell.SharedCD.Duration != want {
			t.Errorf("%s: the shared cooldown is %s, want %s", item.Name, spell.SharedCD.Duration, want)
		}
		if got, want := max(spell.CD.Duration, spell.SharedCD.Duration), max(item.CooldownDuration, item.CategoryCooldownDuration); got != want {
			t.Errorf("%s: the cooldown is %s, want %s", item.Name, got, want)
		}
	}
}

// The cooldowns of hand-written on-use items are those the game files state.
func TestOnUseItemCooldowns(t *testing.T) {
	const shiftingNaaruSliver, theBlackBook = 34429, 19337
	for _, id := range []int32{shiftingNaaruSliver, theBlackBook} {
		_, character := newGearFight(warlockPlayer(), slotItems{proto.ItemSlot_ItemSlotTrinket1: {Id: id}}, nil)
		item := core.GetItemByID(id)
		want := time.Duration(item.ItemEffects[0].GetOnUse().CooldownMs) * time.Millisecond
		if got := character.GetSpell(core.ActionID{ItemID: id}).CD.Duration; got != want {
			t.Errorf("%s: the cooldown is %s, want %s", item.Name, got, want)
		}
	}
}

func warlockPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
		Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{Summon: proto.WarlockOptions_Imp}}}},
	}
}

func magePlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: "2500052300030150330125--053500031003001",
		Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
	}
}

// Four pieces of Aldor Regalia take 24 s off Presence of Mind's cooldown, and nothing off its cast time.
func TestAldorRegaliaShortensCooldowns(t *testing.T) {
	const presenceOfMind = 12043
	pieces := slotItems{
		proto.ItemSlot_ItemSlotHead: {Id: 29076}, proto.ItemSlot_ItemSlotShoulder: {Id: 29079},
		proto.ItemSlot_ItemSlotChest: {Id: 29077}, proto.ItemSlot_ItemSlotLegs: {Id: 29078},
	}
	_, without := newGearFight(magePlayer(), nil, nil)
	_, with := newGearFight(magePlayer(), pieces, nil)
	id := core.ActionID{SpellID: presenceOfMind}
	if got := without.GetSpell(id).CD.Duration - with.GetSpell(id).CD.Duration; got != time.Second*24 {
		t.Errorf("the set shortens the cooldown by %s, want 24s", got)
	}
	if got := with.GetSpell(id).CastTime(); got != 0 {
		t.Errorf("the cast time is %s, want none", got)
	}
}

// Runs the fight on without the player's own swings.
func passTime(sim *core.Simulation, duration time.Duration) {
	core.StepTo(sim, sim.CurrentTime+duration)
}

func spellWith(character *core.Character, matches func(*core.Spell) bool) *core.Spell {
	for _, spell := range character.Spellbook {
		if matches(spell) {
			return spell
		}
	}
	return nil
}

func resetProcCooldowns(character *core.Character) {
	for _, aura := range character.GetAuras() {
		if aura.Icd != nil {
			aura.Icd.Reset()
		}
	}
}

// How many of 1,000 hits of a spell start the buff, each with no proc on cooldown.
func buffStarts(sim *core.Simulation, character *core.Character, buff *core.Aura, spell *core.Spell, result core.SpellResult) int {
	character.AutoAttacks.CancelAutoSwing(sim)
	starts := 0
	for range 1000 {
		buff.Deactivate(sim)
		resetProcCooldowns(character)
		hit := result
		hit.Target = character.CurrentTarget
		character.OnSpellHitDealt(sim, spell, &hit)
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
		if buff.IsActive() {
			starts++
		}
	}
	return starts
}

var landedHit, missedHit = core.SpellResult{Outcome: core.OutcomeHit, Damage: 100}, core.SpellResult{Outcome: core.OutcomeMiss}

// Syphon of the Nathrezim leeches from landed swings alone, and the leech makes threat.
func TestSyphonOfTheNathrezim(t *testing.T) {
	const syphonOfTheNathrezim, leech = 32262, 40293
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: syphonOfTheNathrezim}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	character.GetAura("Siphon Essence").Activate(sim)
	metrics := &character.GetSpell(core.ActionID{SpellID: leech}).SpellMetrics[character.CurrentTarget.UnitIndex]
	for outcome, want := range map[core.HitOutcome]int32{core.OutcomeMiss: 0, core.OutcomeDodge: 0, core.OutcomeHit: 1} {
		before := metrics.Casts
		character.OnSpellHitDealt(sim, character.AutoAttacks.MHAuto(), &core.SpellResult{Target: character.CurrentTarget, Outcome: outcome})
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
		if got := metrics.Casts - before; got != want {
			t.Errorf("a swing with the outcome %s leeches %d times, want %d", outcome, got, want)
		}
	}
	if want := metrics.TotalDamage * character.PseudoStats.ThreatMultiplier; want == 0 || math.Abs(metrics.TotalThreat-want) > 0.01 {
		t.Errorf("%.1f threat for %.1f damage", metrics.TotalThreat, metrics.TotalDamage)
	}
}

func catPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassDruid, Race: proto.Race_RaceNightElf, TalentsString: "-503032132322105301251-05503301",
		Spec: &proto.Player_FeralCatDruid{FeralCatDruid: &proto.FeralCatDruid{Options: &proto.FeralCatDruid_Options{}}},
	}
}

func balancePlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassDruid, Race: proto.Race_RaceNightElf, TalentsString: "510022312503135231351--520033",
		Spec: &proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}}}},
	}
}

// Mangle and Starfire start these items' buffs when they land, not when they miss.
func TestDruidItemProcsNeedALandedHit(t *testing.T) {
	const mangle, starfire = 33983, 26986
	const idolOfTerror, idolOfTheWhiteStag, ashtongueTalisman = 33509, 32257, 32486
	for _, tc := range []struct {
		player    *proto.Player
		slot      proto.ItemSlot
		itemID    int32
		buff      string
		spellID   int32
		minStarts int // Of 1,000 landed hits.
	}{
		{catPlayer(), rangedSlot, idolOfTerror, "Idol of Terror Proc", mangle, 750},
		{catPlayer(), rangedSlot, idolOfTheWhiteStag, "Idol of the White Stag Proc", mangle, 1000},
		{catPlayer(), proto.ItemSlot_ItemSlotTrinket1, ashtongueTalisman, "Ashtongue Talisman of Equilibrium (Mangle)", mangle, 300},
		{balancePlayer(), proto.ItemSlot_ItemSlotTrinket1, ashtongueTalisman, "Ashtongue Talisman of Equilibrium (Starfire)", starfire, 150},
	} {
		sim, character := newGearFight(tc.player, slotItems{tc.slot: {Id: tc.itemID}}, nil)
		buff := character.GetAura(tc.buff)
		spell := spellWith(character, func(spell *core.Spell) bool { return spell.ActionID.SpellID == tc.spellID })
		if starts := buffStarts(sim, character, buff, spell, landedHit); starts < tc.minStarts {
			t.Errorf("%s: %d of 1,000 landed hits start it, want at least %d", tc.buff, starts, tc.minStarts)
		}
		if starts := buffStarts(sim, character, buff, spell, missedHit); starts > 0 {
			t.Errorf("%s: %d of 1,000 missed hits start it", tc.buff, starts)
		}
	}
}

func paladinPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassPaladin, Race: proto.Race_RaceBloodElf, TalentsString: "-0530513050000142521051-052050003003",
		Spec: &proto.Player_ProtectionPaladin{ProtectionPaladin: &proto.ProtectionPaladin{Options: &proto.ProtectionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}},
	}
}

// Seal of Blood's hits, which are procs, grant the mana of two pieces of Lightbringer Battlegear.
func TestLightbringerBattlegearHearsSealOfBlood(t *testing.T) {
	const sealOfBlood = 31893
	player := paladinPlayer()
	player.Spec = &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}
	sim, character := newGearFight(player, slotItems{
		proto.ItemSlot_ItemSlotHead: {Id: 30989}, proto.ItemSlot_ItemSlotChest: {Id: 30990}, mainHandSlot: {Id: dragonmaw},
	}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	character.SpendMana(sim, character.CurrentMana(), character.NewManaMetrics(core.ActionID{SpellID: 1}))
	gains := 0
	for range 1000 {
		before := character.CurrentMana()
		character.OnSpellHitDealt(sim, character.GetSpell(core.ActionID{SpellID: sealOfBlood}), &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
		if character.CurrentMana() > before {
			gains++
		}
		character.SpendMana(sim, character.CurrentMana(), character.NewManaMetrics(core.ActionID{SpellID: 1}))
	}
	if gains < 120 || gains > 280 {
		t.Errorf("%d of 1,000 hits grant mana, want about 200", gains)
	}
}

// Skycall Totem hears the overloads of Lightning Bolt too.
func TestSkycallTotemHearsOverloads(t *testing.T) {
	const skycallTotem, lightningBolt = 33506, 25449
	sim, character := newGearFight(shamanPlayer(), slotItems{rangedSlot: {Id: skycallTotem}}, nil)
	overload := spellWith(character, func(spell *core.Spell) bool {
		return spell.ActionID.SpellID == lightningBolt && spell.Flags.Matches(core.SpellFlagProc)
	})
	if starts := buffStarts(sim, character, character.GetAura("Energized"), overload, landedHit); starts < 80 || starts > 230 {
		t.Errorf("%d of 1,000 overloads start the buff, want about 150", starts)
	}
}

func shamanPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassShaman, Race: proto.Race_RaceTroll, TalentsString: "55003105100213351051--05105301005",
		Spec: &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
	}
}

// Mystical Skyfire Diamond procs from spells, not from Stormstrike.
func TestMysticalSkyfireDiamondHearsSpells(t *testing.T) {
	const helm, mystical, stormstrike, lightningBolt = 29021, 25893, 17364, 25449
	player := shamanPlayer()
	player.TalentsString = "03-500502210501133531151-50005301"
	player.Spec = &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}
	sim, character := newGearFight(player, slotItems{proto.ItemSlot_ItemSlotHead: {Id: helm, Gems: []int32{mystical}}, mainHandSlot: {Id: dragonmaw}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	focus := character.GetAuraByID(core.ActionID{SpellID: 18803})
	for spellID, wantsProcs := range map[int32]bool{stormstrike: false, lightningBolt: true} {
		procs := 0
		for range 300 {
			focus.Deactivate(sim)
			resetProcCooldowns(character)
			character.OnCastComplete(sim, character.GetSpell(core.ActionID{SpellID: spellID}))
			passTime(sim, core.SpellBatchWindow+time.Millisecond)
			if focus.IsActive() {
				procs++
			}
		}
		if (procs > 0) != wantsProcs {
			t.Errorf("%d procs on 300 casts of spell %d", procs, spellID)
		}
	}
}

// Romulo's Poison can crit.
func TestRomulosPoisonCanCrit(t *testing.T) {
	const romulosPoisonVial, romulosPoison = 28579, 34587
	sim, character := newGearFight(warriorPlayer(), slotItems{proto.ItemSlot_ItemSlotTrinket1: {Id: romulosPoisonVial}, mainHandSlot: {Id: dragonmaw}}, nil)
	poison := character.GetSpell(core.ActionID{SpellID: romulosPoison})
	poison.BonusCritPercent = 100
	for range 20 {
		poison.ApplyEffects(sim, character.CurrentTarget, poison)
	}
	if poison.SpellMetrics[character.CurrentTarget.UnitIndex].Crits == 0 {
		t.Error("no crit at 100% crit chance")
	}
}

// The Lightning Capacitor's bolts make threat, and Prism of Inner Calm takes 150 off for a melee crit and
// 1,000 for a spell crit.
func TestTrinketThreat(t *testing.T) {
	const lightningCapacitor, lightningBolt, prismOfInnerCalm = 28785, 37661, 30621
	trinket := proto.ItemSlot_ItemSlotTrinket1

	sim, character := newGearFight(warriorPlayer(), slotItems{trinket: {Id: lightningCapacitor}}, nil)
	bolt := character.GetSpell(core.ActionID{SpellID: lightningBolt})
	for range 20 {
		bolt.ApplyEffects(sim, character.CurrentTarget, bolt)
	}
	passTime(sim, time.Second*5)
	metrics := bolt.SpellMetrics[character.CurrentTarget.UnitIndex]
	if want := metrics.TotalDamage * character.PseudoStats.ThreatMultiplier; want == 0 || math.Abs(metrics.TotalThreat-want) > 0.01 {
		t.Errorf("The Lightning Capacitor: %.0f threat for %.0f damage", metrics.TotalThreat, metrics.TotalDamage)
	}

	sim, character = newGearFight(paladinPlayer(), slotItems{trinket: {Id: prismOfInnerCalm}, mainHandSlot: {Id: dragonmaw}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	for _, crit := range []struct {
		spell           *core.Spell
		threatReduction int32
		threat          float64
	}{
		{character.AutoAttacks.MHAuto(), 38329, 150},
		{spellWith(character, func(spell *core.Spell) bool { return spell.Matches(paladin.SpellMaskExorcism) }), 38328, 1000},
	} {
		for _, outcome := range []core.HitOutcome{core.OutcomeCrit, core.OutcomeHit} {
			character.OnSpellHitDealt(sim, crit.spell, &core.SpellResult{Target: character.CurrentTarget, Outcome: outcome, Damage: 100})
		}
		passTime(sim, core.SpellBatchWindow*2)
		reduction := character.GetSpell(core.ActionID{SpellID: crit.threatReduction})
		if reduction == nil {
			t.Fatalf("Prism of Inner Calm: no spell %d takes threat off", crit.threatReduction)
		}
		got, want := reduction.SpellMetrics[character.CurrentTarget.UnitIndex].TotalThreat, -crit.threat*character.PseudoStats.ThreatMultiplier
		if math.Abs(got-want) > 0.01 {
			t.Errorf("Prism of Inner Calm: a crit and a hit of %v change the threat by %.1f, want %.1f", crit.spell.ActionID, got, want)
		}
	}
}

// The flat bonuses of Justicar Armor (15 on Holy Shield) and Idol of the Avenger (25 on Wrath) reach the damage whole.
func TestFlatDamageBonusesAreNotScaled(t *testing.T) {
	const holyShield, wrath, idolOfTheAvenger = 27179, 26985, 31025
	armor := slotItems{
		proto.ItemSlot_ItemSlotHead: {Id: 29068}, proto.ItemSlot_ItemSlotShoulder: {Id: 29070},
		proto.ItemSlot_ItemSlotChest: {Id: 29066}, proto.ItemSlot_ItemSlotHands: {Id: 29067},
	}
	for _, tc := range []struct {
		name  string
		class func() *proto.Player
		gear  slotItems
		spell core.ActionID
		bonus float64
	}{
		{"Justicar Armor", paladinPlayer, armor, core.ActionID{SpellID: holyShield, Tag: 2}, 15},
		{"Idol of the Avenger", balancePlayer, slotItems{rangedSlot: {Id: idolOfTheAvenger}}, core.ActionID{SpellID: wrath}, 25},
	} {
		// The mean damage without crits, misses, resists and multipliers.
		mean := func(gear slotItems) float64 {
			sim, character := newGearFight(tc.class(), gear, nil)
			spell := character.GetSpell(tc.spell)
			spell.Flags |= core.SpellFlagIgnoreModifiers | core.SpellFlagIgnoreResists
			spell.BonusHitPercent, spell.BonusCritPercent, spell.BonusSpellDamage = 100, -100, -character.GetStat(stats.SpellDamage)
			for range 1000 {
				spell.ApplyEffects(sim, character.CurrentTarget, spell)
				passTime(sim, time.Millisecond*50)
			}
			metrics := spell.SpellMetrics[character.CurrentTarget.UnitIndex]
			return metrics.TotalDamage / float64(metrics.Hits)
		}
		if got := mean(tc.gear) - mean(nil); math.Abs(got-tc.bonus) > 4 {
			t.Errorf("%s adds %.1f damage, want %v", tc.name, got, tc.bonus)
		}
	}
}

// A meta gem's plain stats count once.
func TestMetaGemStatsCountOnce(t *testing.T) {
	const helm, bracing, brutal = 29021, 25897, 25899
	wearing := func(gem int32) *core.Character {
		_, character := newGearFight(warriorPlayer(), slotItems{proto.ItemSlot_ItemSlotHead: {Id: helm, Gems: []int32{gem}}}, nil)
		return character
	}
	without := wearing(0)
	for gem, bonus := range map[int32]stats.Stats{bracing: {stats.HealingPower: 26, stats.SpellDamage: 9}, brutal: {stats.PhysicalDamage: 3}} {
		with := wearing(gem)
		for stat, want := range bonus {
			if got := with.GetStat(stats.Stat(stat)) - without.GetStat(stats.Stat(stat)); want != 0 && got != want {
				t.Errorf("gem %d adds %v %s, want %v", gem, got, stats.Stat(stat).StatName(), want)
			}
		}
	}
}

func hunterPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
		Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{PetType: proto.HunterOptions_Ravager, PetUptime: 1}}}},
	}
}

// Mongoose speeds melee swings alone.
func TestMongooseLeavesRangedSwings(t *testing.T) {
	const mongoose, bow = 2673, 28504
	sim, character := newGearFight(hunterPlayer(), slotItems{mainHandSlot: {Id: dragonmaw, Enchant: mongoose}, rangedSlot: {Id: bow}}, nil)
	melee, ranged := character.TotalMeleeHasteMultiplier(), character.TotalRangedHasteMultiplier()
	character.GetAura("Lightning Speed (MH)").Activate(sim)
	if got := character.TotalRangedHasteMultiplier() / ranged; got != 1 {
		t.Errorf("shots are %v times as fast, want 1", got)
	}
	if got := character.TotalMeleeHasteMultiplier() / melee; math.Abs(got-1.02) > 1e-9 {
		t.Errorf("swings are %v times as fast, want 1.02", got)
	}
}

// Eye of the Dead's bonus ends after five spells.
func TestEyeOfTheDeadLastsFiveSpells(t *testing.T) {
	const eyeOfTheDead, arcaneBlast = 23047, 30451
	sim, character := newGearFight(magePlayer(), slotItems{proto.ItemSlot_ItemSlotTrinket1: {Id: eyeOfTheDead}}, nil)
	before := character.GetStat(stats.SpellDamage)
	character.GetSpell(core.ActionID{ItemID: eyeOfTheDead}).Cast(sim, character.CurrentTarget)
	for spells := 1; spells <= 5; spells++ {
		if got := character.GetStat(stats.SpellDamage) - before; got != 150 {
			t.Errorf("spell %d starts with %v bonus spell damage, want 150", spells, got)
		}
		character.OnSpellHitDealt(sim, character.GetSpell(core.ActionID{SpellID: arcaneBlast}), &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
		passTime(sim, time.Second)
	}
	if got := character.GetStat(stats.SpellDamage) - before; got != 0 {
		t.Errorf("%v bonus spell damage stay after five spells", got)
	}
}

// What an engineer's explosives do: a sapper deals its user less than the enemies, bombs fly at the game's speed, and the
// turret, which the sim does not have, does no harm.
func TestExplosives(t *testing.T) {
	const goblinSapper, adamantiteGrenade, flameTurret = 10646, 23737, 23841
	engineer := func(consumes *proto.ConsumesSpec) (*core.Simulation, *core.Character) {
		player := warriorPlayer()
		player.Profession1, player.Consumables = proto.Profession_Engineering, consumes
		return newGearFight(player, nil, nil)
	}

	for _, tc := range []struct {
		id       int32
		min, max float64
	}{
		{superSapper, 675, 1125},
		{goblinSapper, 375, 625},
	} {
		sim, character := engineer(&proto.ConsumesSpec{ExtraIds: []int32{tc.id}})
		sapper := character.GetSpell(core.ActionID{ItemID: tc.id})
		sapper.BonusCritPercent = -100
		total, metrics := 0.0, &sapper.SpellMetrics[character.UnitIndex]
		for range 200 {
			before := metrics.TotalDamage
			sapper.ApplyEffects(sim, character.CurrentTarget, sapper)
			damage := metrics.TotalDamage - before
			if total += damage; damage > tc.max {
				t.Fatalf("%d deals %.0f to its user, want %v to %v", tc.id, damage, tc.min, tc.max)
			}
		}
		if mean := total / 200; mean < tc.min || mean > tc.max {
			t.Errorf("%d deals %.0f to its user on average, want %v to %v", tc.id, mean, tc.min, tc.max)
		}
	}

	for explosive, speed := range map[int32]float64{adamantiteGrenade: 25, crystalCharge: 14} {
		_, character := engineer(&proto.ConsumesSpec{ExplosiveId: explosive})
		if got := character.GetSpell(core.ActionID{ItemID: explosive}).MissileSpeed; got != speed {
			t.Errorf("%d flies at %v yards a second, want %v", explosive, got, speed)
		}
	}
	engineer(&proto.ConsumesSpec{ExplosiveId: flameTurret})
}

// Gift of Arthas answers melee hits, each with the same chance, and no spells. Bulwark of Azzinoth hears no spells either.
func TestHitTakenProcsHearMeleeHits(t *testing.T) {
	const giftOfArthas, bulwarkOfAzzinoth, lightningBolt = 9088, 32375, 25449
	player := shamanPlayer()
	player.Consumables = &proto.ConsumesSpec{GuardianElixirId: giftOfArthas}
	sim, character := newGearFight(player, slotItems{offHandSlot: {Id: bulwarkOfAzzinoth}}, nil)
	swing := sim.Encounter.ActiveTargetUnits[0].AutoAttacks.MHAuto()
	take := func(spell *core.Spell, outcome core.HitOutcome) {
		character.OnSpellHitTaken(sim, spell, &core.SpellResult{Target: &character.Unit, Outcome: outcome, Damage: 1})
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
	}

	disease := character.GetSpell(core.ActionID{SpellID: 11374})
	casts := func() (casts int32) {
		for i := range disease.SpellMetrics {
			casts += disease.SpellMetrics[i].Casts
		}
		return casts
	}
	for range 1000 {
		take(swing, core.OutcomeHit)
	}
	if got := casts(); got < 200 || got > 400 {
		t.Errorf("Gift of Arthas: %d casts on 1,000 swings, want about 300", got)
	}

	armor, procs, before := character.GetAura("Unbreakable"), 0, casts()
	for range 1000 {
		armor.Deactivate(sim)
		resetProcCooldowns(character)
		take(character.GetSpell(core.ActionID{SpellID: lightningBolt}), core.OutcomeHit)
		if armor.IsActive() {
			procs++
		}
	}
	if got := casts() - before; got > 0 || procs > 0 {
		t.Errorf("1,000 spell hits: %d casts of Gift of Arthas and %d procs of Bulwark of Azzinoth, want none", got, procs)
	}
}

func protWarriorPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, TalentsString: "35000301302-03-0055511033001101501351",
		Spec: &proto.Player_ProtectionWarrior{ProtectionWarrior: &proto.ProtectionWarrior{Options: &proto.ProtectionWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
	}
}

// Warbringer Armor: a parry in four gives the absorb, and Revenge's bonus lasts 15 seconds, for one other ability.
// Destroyer Armor: the block value goes with the next hit, also with one it blocks in full.
func TestWarriorTankSets(t *testing.T) {
	head, shoulder, chest, hands, legs := proto.ItemSlot_ItemSlotHead, proto.ItemSlot_ItemSlotShoulder, proto.ItemSlot_ItemSlotChest, proto.ItemSlot_ItemSlotHands, proto.ItemSlot_ItemSlotLegs
	const revenge, shieldSlam = 30357, 30356
	sim, character := newGearFight(protWarriorPlayer(), slotItems{
		head: {Id: 29011}, chest: {Id: 29012}, legs: {Id: 29015}, shoulder: {Id: 29016}, hands: {Id: 29017}, mainHandSlot: {Id: dragonmaw},
	}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	swing := sim.Encounter.ActiveTargetUnits[0].AutoAttacks.MHAuto()
	absorb, absorbs := character.GetAura("Blade Turning"+character.Label), 0
	for range 1000 {
		absorb.Deactivate(sim)
		character.OnSpellHitTaken(sim, swing, &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeParry})
		if absorb.IsActive() {
			absorbs++
		}
	}
	if absorbs < 150 || absorbs > 350 {
		t.Errorf("%d of 1,000 parries give the absorb, want about 250", absorbs)
	}

	ability := character.GetSpell(core.ActionID{SpellID: revenge})
	noBonus := ability.DamageMultiplierAdditive
	bonusAfter := func(spellID int32) float64 {
		character.OnSpellHitDealt(sim, character.GetSpell(core.ActionID{SpellID: spellID}), &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
		return ability.DamageMultiplierAdditive - noBonus
	}
	for _, step := range []struct {
		name    string
		spellID int32
		want    float64
	}{{"Revenge", revenge, 0.1}, {"a second Revenge", revenge, 0.1}, {"another ability", shieldSlam, 0}, {"Revenge again", revenge, 0.1}} {
		if got := bonusAfter(step.spellID); math.Abs(got-step.want) > 1e-9 {
			t.Errorf("the bonus after %s is %.2f, want %.2f", step.name, got, step.want)
		}
	}
	if passTime(sim, time.Second*16); math.Abs(ability.DamageMultiplierAdditive-noBonus) > 1e-9 {
		t.Error("the bonus is still up 16 seconds after Revenge")
	}

	sim, character = newGearFight(protWarriorPlayer(), slotItems{head: {Id: 30115}, chest: {Id: 30113}, mainHandSlot: {Id: dragonmaw}}, nil)
	block := character.GetAura("Reinforced Shield")
	block.Activate(sim)
	character.OnSpellHitTaken(sim, sim.Encounter.ActiveTargetUnits[0].AutoAttacks.MHAuto(), &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeBlock})
	if block.IsActive() {
		t.Error("a fully blocked hit leaves the block value of Destroyer Armor up")
	}
}

// A judgement raises the block value by 186 for 5 seconds with Tome of the Lightbringer.
func TestTomeOfTheLightbringer(t *testing.T) {
	const tomeOfTheLightbringer, judgementOfRighteousness = 32368, 27157
	sim, character := newGearFight(paladinPlayer(), slotItems{rangedSlot: {Id: tomeOfTheLightbringer}, offHandSlot: {Id: skullflameShield}}, nil)
	before := character.GetStat(stats.BlockValue)
	judgement := character.GetSpell(core.ActionID{SpellID: judgementOfRighteousness})
	judgement.BonusHitPercent = -100 // A resisted one counts.
	judgement.Cast(sim, character.CurrentTarget)
	passTime(sim, time.Second)
	if got := character.GetStat(stats.BlockValue) - before; got != 186 {
		t.Errorf("a judgement raises the block value by %v, want 186", got)
	}
	passTime(sim, time.Second*5)
	if got := character.GetStat(stats.BlockValue) - before; got != 0 {
		t.Errorf("after 5 seconds %v block value stay", got)
	}
}

// Each Libram of Fortitude raises the resilience after a judgement.
func TestLibramsOfFortitude(t *testing.T) {
	const sealOfRighteousness, judgement = 27155, 20271
	for item, resilience := range map[int32]float64{33936: 26, 33937: 31, 33938: 34, 35039: 39} {
		sim, character := newGearFight(paladinPlayer(), slotItems{rangedSlot: {Id: item}}, nil)
		before := character.GetStat(stats.ResilienceRating)
		for _, spellID := range []int32{sealOfRighteousness, judgement} {
			if !character.GetSpell(core.ActionID{SpellID: spellID}).Cast(sim, character.CurrentTarget) {
				t.Fatalf("spell %d is not cast", spellID)
			}
			passTime(sim, time.Second*2)
		}
		if got := character.GetStat(stats.ResilienceRating) - before; got != resilience {
			t.Errorf("libram %d: a judgement gives %v resilience rating, want %v", item, got, resilience)
		}
	}
}

// Ardent Defender goes by the health at the hit: after a heal above 35% the next hit is a full one. It comes before the block.
func TestArdentDefenderAfterAHeal(t *testing.T) {
	const blockValue = 100
	player := paladinPlayer()
	player.TalentsString = "-0530513050000142521551-05"
	sim, character := newGearFight(player, nil, nil)
	swing := sim.Encounter.ActiveTargetUnits[0].AutoAttacks.MHAuto()
	hit := func(healthPercent, blocked float64) float64 {
		character.RemoveHealth(sim, character.CurrentHealth()-healthPercent*character.MaxHealth())
		return swing.CalcDamage(sim, &character.Unit, 1000, func(_ *core.Simulation, result *core.SpellResult, _ *core.AttackTable) {
			result.Outcome = core.OutcomeBlock
			result.Damage -= blocked
		}).Damage
	}
	full, low, lowBlocked := hit(0.9, 0), hit(0.3, 0), hit(0.3, blockValue)
	character.OnSpellHitTaken(sim, swing, &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeHit, Damage: 1})
	passTime(sim, core.SpellBatchWindow+time.Millisecond)
	if math.Abs(low-full*0.7) > 1e-6 {
		t.Errorf("a hit of %.1f deals %.1f at 30%% health, want %.1f", full, low, full*0.7)
	}
	if want := full*0.7 - blockValue; math.Abs(lowBlocked-want) > 1e-6 {
		t.Errorf("blocked for %d it deals %.1f, want %.1f", blockValue, lowBlocked, want)
	}
	character.GainHealth(sim, character.MaxHealth(), character.NewHealthMetrics(core.ActionID{SpellID: 1}))
	if healed := hit(0.9, 0); math.Abs(healed-full) > 1e-6 {
		t.Errorf("a hit after a heal deals %.1f, want %.1f", healed, full)
	}
}

// Concentration Aura ignores 35% of the pushbacks, 50% with the talent.
func TestConcentrationAura(t *testing.T) {
	for improved, want := range map[proto.TristateEffect]float64{proto.TristateEffect_TristateEffectRegular: 0.65, proto.TristateEffect_TristateEffectImproved: 0.5} {
		player := magePlayer()
		player.Equipment = &proto.EquipmentSpec{}
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid:       core.SinglePlayerRaidProto(player, &proto.PartyBuffs{ConcentrationAura: improved}, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1},
		}, simsignals.CreateSignals())
		sim.Reset()
		if got := sim.Raid.Parties[0].Players[0].GetCharacter().PseudoStats.PushbackChance; math.Abs(got-want) > 1e-9 {
			t.Errorf("%s: the chance of a pushback is %.2f, want %.2f", improved, got, want)
		}
	}
}

// Stoneform raises armor alone, so a dwarf at full health spends no global cooldown on it.
func TestStoneformIsNoDamageCooldown(t *testing.T) {
	player := warriorPlayer()
	player.Race = proto.Race_RaceDwarf
	player.Rotation = core.APLRotationFromJsonString(`{"type":"TypeAPL","priorityList":[{"action":{"autocastOtherCooldowns":{}}}]}`)
	sim, character := newGearFight(player, slotItems{mainHandSlot: {Id: dragonmaw}}, nil)
	for !sim.Step() {
	}
	casts := int32(0)
	for _, metrics := range character.GetSpell(core.ActionID{SpellID: 20594}).SpellMetrics {
		casts += metrics.Casts
	}
	if casts > 0 {
		t.Errorf("%d casts of Stoneform at full health", casts)
	}
}

// Effects of items in the swap set are off, and what only a use or a seal starts is off with the item worn, too.
func TestSwapSetEffects(t *testing.T) {
	trinket, head, shoulder := proto.ItemSlot_ItemSlotTrinket1, proto.ItemSlot_ItemSlotHead, proto.ItemSlot_ItemSlotShoulder
	const bow = 28772
	dawnstoneCrab, jomGabbar := core.ActionID{SpellID: 31039}, core.ActionID{SpellID: 29602}
	one := func(slot proto.ItemSlot, id int32) slotItems { return slotItems{slot: {Id: id}} }
	isUp := func(label string) func(*core.Simulation, *core.Character) bool {
		return func(_ *core.Simulation, character *core.Character) bool { return character.GetAura(label).IsActive() }
	}
	canUse := func(id core.ActionID) func(*core.Simulation, *core.Character) bool {
		return func(sim *core.Simulation, character *core.Character) bool {
			return character.GetSpell(id).CanCast(sim, character.CurrentTarget)
		}
	}
	above := func(value func(*core.Character) float64, gear slotItems, class func() *proto.Player) func(*core.Simulation, *core.Character) bool {
		_, base := newGearFight(class(), gear, gear)
		return func(_ *core.Simulation, character *core.Character) bool { return value(character) > value(base)+1e-9 }
	}
	shotHit := func(character *core.Character) float64 { return character.AutoAttacks.RangedAuto().BonusHitPercent }
	shotCrit := func(character *core.Character) float64 { return character.AutoAttacks.RangedAuto().BonusCritPercent }
	petCrit := func(character *core.Character) float64 { return character.Pets[0].GetStat(stats.PhysicalCritPercent) }

	for _, tc := range []struct {
		name       string
		class      func() *proto.Player
		gear, swap slotItems
		want       bool
		got        func(*core.Simulation, *core.Character) bool
	}{
		{"Libram of Zeal worn, no seal", paladinPlayer, one(rangedSlot, 27983), one(rangedSlot, 33503), false, isUp("Libram of Zeal")},
		{"Pendant of the Violet Eye worn, not used", magePlayer, one(trinket, 28727), one(trinket, 29370), false, isUp("Enlightenment Trigger")},
		{"Dawnstone Crab worn", warriorPlayer, one(trinket, 24125), one(trinket, 28830), true, canUse(dawnstoneCrab)},
		{"Dawnstone Crab in the swap set", warriorPlayer, one(trinket, 28830), one(trinket, 24125), false, canUse(dawnstoneCrab)},
		{"Jom Gabbar worn", warriorPlayer, one(trinket, 23570), one(trinket, 28830), true, canUse(jomGabbar)},
		{"Jom Gabbar in the swap set", warriorPlayer, one(trinket, 28830), one(trinket, 23570), false, canUse(jomGabbar)},
		{"Wolfshead Helm worn", catPlayer, one(head, 8345), one(head, 29098), true, isUp("Wolfshead Helm")},
		{"Wolfshead Helm in the swap set", catPlayer, one(head, 29098), one(head, 8345), false, isUp("Wolfshead Helm")},
		{"Tome of Fiery Redemption worn", paladinPlayer, one(trinket, 30447), one(trinket, 28830), true, isUp("Tome of Fiery Redemption")},
		{"Tome of Fiery Redemption in the swap set", paladinPlayer, one(trinket, 28830), one(trinket, 30447), false, isUp("Tome of Fiery Redemption")},
		{"Beast-tamer's Shoulders worn", hunterPlayer, one(shoulder, 30892), one(shoulder, 29084), true, above(petCrit, one(shoulder, 29084), hunterPlayer)},
		{"Beast-tamer's Shoulders in the swap set", hunterPlayer, one(shoulder, 29084), one(shoulder, 30892), false, above(petCrit, one(shoulder, 29084), hunterPlayer)},
		{"hit scope worn", hunterPlayer, slotItems{rangedSlot: {Id: bow, Enchant: 2523}}, one(rangedSlot, bow), true, above(shotHit, one(rangedSlot, bow), hunterPlayer)},
		{"hit scope in the swap set", hunterPlayer, one(rangedSlot, bow), slotItems{rangedSlot: {Id: bow, Enchant: 2523}}, false, above(shotHit, one(rangedSlot, bow), hunterPlayer)},
		{"crit scope worn", hunterPlayer, slotItems{rangedSlot: {Id: bow, Enchant: 2724}}, one(rangedSlot, bow), true, above(shotCrit, one(rangedSlot, bow), hunterPlayer)},
		{"crit scope in the swap set", hunterPlayer, one(rangedSlot, bow), slotItems{rangedSlot: {Id: bow, Enchant: 2724}}, false, above(shotCrit, one(rangedSlot, bow), hunterPlayer)},
		{"run speed of a worn meta gem with a helm in the swap set", warriorPlayer, slotItems{head: {Id: 29021, Gems: []int32{25894}}}, one(head, 29021), true,
			func(_ *core.Simulation, character *core.Character) bool {
				return character.PseudoStats.MovementSpeedMultiplier > 1
			}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, character := newGearFight(tc.class(), tc.gear, tc.swap)
			if got := tc.got(sim, character); got != tc.want {
				t.Errorf("the effect is there: %v, want %v", got, tc.want)
			}
		})
	}

}

// Libram of Zeal, swapped in while Seal of the Crusader is up, counts from the next cast of the seal.
func TestLibramOfZealSwappedInUnderTheSeal(t *testing.T) {
	const libramOfZeal, otherLibram, sealOfTheCrusader = 27983, 33503, 27158
	sim, character := newGearFight(paladinPlayer(), slotItems{rangedSlot: {Id: otherLibram}}, slotItems{rangedSlot: {Id: libramOfZeal}})
	bonus := character.GetAura("Libram of Zeal")
	castSeal := func() {
		if !character.GetSpell(core.ActionID{SpellID: sealOfTheCrusader}).Cast(sim, character.CurrentTarget) {
			t.Fatal("the seal is not cast")
		}
		passTime(sim, time.Second*2)
	}
	castSeal()
	character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	passTime(sim, time.Second*2)
	if bonus.IsActive() {
		t.Error("the swap alone starts the bonus")
	}
	if castSeal(); !bonus.IsActive() {
		t.Error("a new cast of the seal does not start the bonus")
	}
}

// Dragonmaw and Dragonstrike give one buff, which renews and does not stack.
func TestSameBuffFromTwoWeapons(t *testing.T) {
	const dragonstrike = 28439
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: dragonmaw}, offHandSlot: {Id: dragonstrike}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	before := character.GetStat(stats.MeleeHasteRating)
	for _, swing := range []*core.Spell{character.AutoAttacks.MHAuto(), character.AutoAttacks.OHAuto()} {
		for range 1000 {
			character.OnSpellHitDealt(sim, swing, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
	}
	passTime(sim, core.SpellBatchWindow+time.Millisecond)
	if got := character.GetStat(stats.MeleeHasteRating) - before; got != 212 {
		t.Errorf("both weapons proc and give %v haste rating, want 212", got)
	}
}

// Quagmirran's Eye and Scarab of the Infinite Cycle share a buff, and each keeps its own cooldown.
func TestSharedBuffKeepsEachCooldown(t *testing.T) {
	const quagmirransEye, scarabOfTheInfiniteCycle = 27683, 28190
	_, character := newGearFight(magePlayer(), slotItems{
		proto.ItemSlot_ItemSlotTrinket1: {Id: quagmirransEye}, proto.ItemSlot_ItemSlotTrinket2: {Id: scarabOfTheInfiniteCycle},
	}, nil)
	buffs := character.ItemProcBuffs
	if len(buffs) != 2 || buffs[0].Aura != buffs[1].Aura {
		t.Fatalf("%d proc buffs, want two of one aura", len(buffs))
	}
	for i, item := range []string{"Quagmirran's Eye", "Scarab of the Infinite Cycle"} {
		if buffs[i].Icd != character.GetAura(item).Icd {
			t.Errorf("%s: its buff has the cooldown of another item", item)
		}
	}
}

// A landed Sunder Armor deals no damage and still rolls the equip procs a white hit rolls.
func TestSunderArmorRollsEquipProcs(t *testing.T) {
	const dragonspineTrophy, sunderArmor = 28830, 25225
	sim, character := newGearFight(warriorPlayer(), slotItems{
		proto.ItemSlot_ItemSlotTrinket1: {Id: dragonspineTrophy}, mainHandSlot: {Id: dragonmaw},
	}, nil)
	haste, sunder := character.GetAura("Dragonspine Trophy Proc"), character.GetSpell(core.ActionID{SpellID: sunderArmor})
	if starts := buffStarts(sim, character, haste, sunder, core.SpellResult{Outcome: core.OutcomeHit}); starts < 10 || starts > 100 {
		t.Errorf("%d of 1,000 landed Sunder Armors start the haste, want about 45", starts)
	}
	if starts := buffStarts(sim, character, haste, sunder, missedHit); starts > 0 {
		t.Errorf("%d of 1,000 missed Sunder Armors start the haste", starts)
	}
}

// Band of the Eternal Champion procs once a minute: 5% of the hits of a 3 s weapon, not each first one after its cooldown.
func TestBandOfTheEternalChampionRate(t *testing.T) {
	const bandOfTheEternalChampion = 29301
	sim, character := newGearFight(warriorPlayer(), slotItems{proto.ItemSlot_ItemSlotFinger1: {Id: bandOfTheEternalChampion}, mainHandSlot: {Id: dragonmaw}}, nil)
	buff := character.GetAura("Band of the Eternal Champion Proc")
	if starts := buffStarts(sim, character, buff, character.AutoAttacks.MHAuto(), landedHit); starts < 10 || starts > 100 {
		t.Errorf("%d of 1,000 swings start the buff, want about 45", starts)
	}
}

// Blackout Truncheon's haste procs once a minute from the hits of its hand.
func TestBlackoutTruncheonRate(t *testing.T) {
	const blackoutTruncheon = 27901
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: blackoutTruncheon}, offHandSlot: {Id: dragonmaw}}, nil)
	haste := character.GetAura("Blackout Truncheon Proc")
	if starts := buffStarts(sim, character, haste, character.AutoAttacks.MHAuto(), landedHit); starts == 0 || starts > 70 {
		t.Errorf("%d of 1,000 main hand hits start the haste, want about 25", starts)
	}
	if starts := buffStarts(sim, character, haste, character.AutoAttacks.OHAuto(), landedHit); starts > 0 {
		t.Errorf("%d of 1,000 off hand hits start the haste", starts)
	}
}

// Enchant Chest - Exceptional Mana gives 150 mana.
func TestExceptionalMana(t *testing.T) {
	const robe, exceptionalMana = 29077, 2660
	chest := proto.ItemSlot_ItemSlotChest
	_, without := newGearFight(magePlayer(), slotItems{chest: {Id: robe}}, nil)
	_, with := newGearFight(magePlayer(), slotItems{chest: {Id: robe, Enchant: exceptionalMana}}, nil)
	if got := with.MaxMana() - without.MaxMana(); math.Abs(got-150) > 0.01 {
		t.Errorf("the enchant gives %v mana, want 150", got)
	}
}
