//go:build with_db

package sim

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/sim/druid"
	"github.com/wowsims/tbc/sim/paladin"
	"github.com/wowsims/tbc/sim/rogue"
	"github.com/wowsims/tbc/sim/shaman"
)

// The head, shoulder, chest, hands and leg pieces of a set, those with id 0 left out.
func setPieces(head, shoulder, chest, hands, legs int32) slotItems {
	pieces := slotItems{}
	for slot, id := range map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotHead: head, proto.ItemSlot_ItemSlotShoulder: shoulder, proto.ItemSlot_ItemSlotChest: chest,
		proto.ItemSlot_ItemSlotHands: hands, proto.ItemSlot_ItemSlotLegs: legs,
	} {
		if id != 0 {
			pieces[slot] = &proto.ItemSpec{Id: id}
		}
	}
	return pieces
}

// Measures a value with a set in the swap set: before the swap, after it, and after the swap back. The set's bonus must be
// there after the swap alone. Armor swaps before the pull only.
func checkSwappedSet(t *testing.T, name string, player *proto.Player, set slotItems, bonus float64, measure func(*core.Simulation, *core.Character) float64) {
	t.Helper()
	sim, character := newGearFightOn(player, slotItems{mainHandSlot: {Id: dragonmaw}}, set, core.NewDefaultTarget(), core.NewDefaultTarget())
	character.AutoAttacks.CancelAutoSwing(sim)
	before := measure(sim, character)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
	swapped := measure(sim, character)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Main)
	after := measure(sim, character)
	if !core.WithinToleranceFloat64(bonus, swapped-before, 0.01) || !core.WithinToleranceFloat64(before, after, 0.01) {
		t.Errorf("%s: %.3f before the swap, %.3f with the set, %.3f after the swap back; the set gives %.3f", name, before, swapped, after, bonus)
	}
}

func swapBeforePull(sim *core.Simulation, character *core.Character, set proto.APLActionItemSwap_SwapSet) {
	now := sim.CurrentTime
	sim.CurrentTime = -time.Second
	character.ItemSwap.SwapItems(sim, set, false)
	sim.CurrentTime = now
}

// Bonuses of shaman sets that other spells ask for count while the set is worn, not while it is in the swap set.
func TestShamanSetsInTheSwapSet(t *testing.T) {
	enhancement := func() *proto.Player {
		player := shamanPlayer()
		player.TalentsString = "03-500502210501133531151-50005301"
		player.Spec = &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}
		return player
	}
	// The set's own stats are in the character's, so a totem's part is what changes as it drops.
	totem := func(spellID int32, label string, stat stats.Stat) func(*core.Simulation, *core.Character) float64 {
		return func(sim *core.Simulation, character *core.Character) float64 {
			before := character.GetStat(stat)
			spell := character.GetSpell(core.ActionID{SpellID: spellID})
			spell.ApplyEffects(sim, character.CurrentTarget, spell)
			gain := character.GetStat(stat) - before
			character.GetAura(label).Deactivate(sim)
			return gain
		}
	}
	checkSwappedSet(t, "Cyclone Regalia", shamanPlayer(), setPieces(29035, 29037, 0, 0, 0), 20, totem(3738, "Wrath Of Air Totem (Self)", stats.SpellDamage))
	player := enhancement()
	player.TalentsString = "" // Without the talents that raise strength and the totem.
	checkSwappedSet(t, "Cyclone Harness", player, setPieces(29040, 29043, 0, 0, 0), 12, totem(25528, "Strength Of Earth Totem (Self)", stats.Strength))

	checkSwappedSet(t, "Cataclysm Harness", enhancement(), setPieces(30190, 30194, 30185, 30189, 0), 0.05, func(sim *core.Simulation, character *core.Character) float64 {
		flurry := character.GetAura("Flurry")
		flurry.Deactivate(sim)
		speed := character.PseudoStats.MeleeSpeedMultiplier
		flurry.Activate(sim)
		factor := character.PseudoStats.MeleeSpeedMultiplier / speed
		flurry.Deactivate(sim)
		return factor
	})

	checkSwappedSet(t, "Tidefury Raiment, 4 pieces", shamanPlayer(), setPieces(28349, 27802, 28231, 27510, 0), 1, func(sim *core.Simulation, character *core.Character) float64 {
		character.SpendMana(sim, character.CurrentMana(), character.NewManaMetrics(core.ActionID{SpellID: 1}))
		shield := character.GetAuraByID(core.ActionID{SpellID: 33736})
		resetProcCooldowns(character)
		shield.Activate(sim)
		shield.SetStacks(sim, 3)
		mana := character.CurrentMana()
		proc := spellWith(character, func(spell *core.Spell) bool { return spell.ClassSpellMask == shaman.SpellMaskShieldSelfProc })
		character.OnSpellHitTaken(sim, proc, &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeHit})
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
		gain := character.CurrentMana() - mana
		shield.Deactivate(sim)
		return core.TernaryFloat64(gain > 204+50, 1, 0) // 204 mana without the set, 56 more with it.
	})
	checkSwappedSet(t, "Tidefury Raiment, 4 pieces, mana per 5 seconds", shamanPlayer(), setPieces(28349, 27802, 28231, 27510, 0), 3, func(sim *core.Simulation, character *core.Character) float64 {
		shield := character.GetAuraByID(core.ActionID{SpellID: 33736})
		waterShield := character.GetSpell(core.ActionID{SpellID: 33736})
		waterShield.ApplyEffects(sim, &character.Unit, waterShield) // Renews the one from before the swap.
		with := character.GetStat(stats.MP5)
		shield.Deactivate(sim)
		gain := with - character.GetStat(stats.MP5)
		waterShield.ApplyEffects(sim, &character.Unit, waterShield)
		return gain
	})
	player = shamanPlayer()
	player.TalentsString = ""
	checkSwappedSet(t, "Tidefury Raiment, 2 pieces", player, setPieces(28349, 27802, 0, 0, 0), 0.13, func(sim *core.Simulation, character *core.Character) float64 {
		chainLightning := character.GetSpell(core.ActionID{SpellID: 25442})
		chainLightning.BonusHitPercent, chainLightning.BonusCritPercent = 100, -100
		first, second := &chainLightning.SpellMetrics[character.CurrentTarget.UnitIndex], &chainLightning.SpellMetrics[character.CurrentTarget.UnitIndex+1]
		firstBefore, secondBefore := first.TotalDamage, second.TotalDamage
		for range 20000 {
			chainLightning.ApplyEffects(sim, character.CurrentTarget, chainLightning)
		}
		return (second.TotalDamage - secondBefore) / (first.TotalDamage - firstBefore)
	})
	checkSwappedSet(t, "Skyshatter Regalia", shamanPlayer(), setPieces(31014, 31023, 0, 0, 0), 1, func(sim *core.Simulation, character *core.Character) float64 {
		expirations := &character.Env.Raid.Parties[0].Players[0].(shaman.ShamanAgent).GetShaman().TotemExpirations
		for i := range expirations {
			expirations[i] = core.NeverExpires
		}
		passTime(sim, time.Second*4)
		return core.TernaryFloat64(character.GetAura("Totemic Mastery").IsActive(), 1, 0)
	})
}

// The value of a totem's buff is that of the set worn before the shaman drops one, so that the rotation can tell it is
// stronger than the raid's. A swap under a totem does not reach into the next iteration.
func TestTotemValueBeforeTheFirstTotem(t *testing.T) {
	for _, tc := range []struct {
		pieces slotItems
		label  string
		bonus  float64
	}{
		{setPieces(29040, 29043, 0, 0, 0), "Strength Of Earth Totem (Self)", 12},
		{setPieces(29035, 29037, 0, 0, 0), "Wrath Of Air Totem (Self)", 20},
	} {
		player := shamanPlayer()
		player.TalentsString = ""
		checkSwappedSet(t, tc.label, player, tc.pieces, tc.bonus, func(_ *core.Simulation, character *core.Character) float64 {
			value := character.GetAura(tc.label).ExclusiveEffects[0].Priority
			if value == 0 {
				t.Errorf("%s has no value", tc.label)
			}
			return value
		})

		sim, character := newGearFight(player, nil, tc.pieces)
		value := func() float64 { return character.GetAura(tc.label).ExclusiveEffects[0].Priority }
		before := value()
		swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
		character.GetAura(tc.label).Activate(sim)
		sim.Cleanup()
		sim.Reset()
		if next := value(); next != before {
			t.Errorf("%s: %.0f in the next iteration, want %.0f", tc.label, next, before)
		}
	}
}

// Tidefury Raiment has no class restriction, so the other classes that wear mail load it too, worn or in the swap set.
func TestTidefuryRaimentOnOtherClasses(t *testing.T) {
	loadOnClasses(setPieces(28349, 27802, 28231, 27510, 27909), hunterPlayer(), paladinPlayer(), warriorPlayer())
}

func loadOnClasses(set slotItems, players ...*proto.Player) {
	for _, player := range players {
		newGearFight(player, set, nil)
		newGearFight(player, nil, set)
	}
}

// Bonuses of druid sets count while the set is worn, not while it is in the swap set.
func TestDruidSetsInTheSwapSet(t *testing.T) {
	malorne, nordrassil := setPieces(29098, 29100, 29096, 29097, 0), setPieces(30228, 30230, 30222, 30223, 0)
	player := catPlayer()
	player.TalentsString = "" // Without the talents that raise strength.
	for form, bonus := range map[string]float64{"Cat Form": 30, "Bear Form": 0} {
		checkSwappedSet(t, "Malorne Harness in "+form, player, malorne, bonus, func(sim *core.Simulation, character *core.Character) float64 {
			character.GetAura(form).Activate(sim)
			set := character.GetAura("Malorne Harness 4P")
			if !set.IsActive() {
				return 0
			}
			strength := character.GetStat(stats.Strength)
			set.Deactivate(sim)
			gain := strength - character.GetStat(stats.Strength)
			set.Activate(sim)
			return gain
		})
	}
	checkSwappedSet(t, "Nordrassil Harness", catPlayer(), nordrassil, 75, func(_ *core.Simulation, character *core.Character) float64 {
		return character.Env.Raid.Parties[0].Players[0].(druid.DruidAgent).GetDruid().ShredFlatBonus
	})
}

func roguePlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassRogue, Race: proto.Race_RaceBloodElf, TalentsString: "00532012502-023305200005015002321151",
		Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}},
	}
}

// Bonuses of rogue sets count while the set is worn, not while it is in the swap set.
func TestRogueSetsInTheSwapSet(t *testing.T) {
	checkSwappedSet(t, "Gladiator's Vestments", roguePlayer(), setPieces(25830, 25832, 0, 0, 0), 35, func(sim *core.Simulation, character *core.Character) float64 {
		bonus := character.GetAura("Gladiator's Vestments 2P")
		if !bonus.IsActive() {
			return 0
		}
		resilience := character.GetStat(stats.ResilienceRating)
		bonus.Deactivate(sim)
		gain := resilience - character.GetStat(stats.ResilienceRating)
		bonus.Activate(sim)
		return gain
	})
	checkSwappedSet(t, "Deathmantle", roguePlayer(), setPieces(30146, 30149, 0, 0, 0), 40, func(_ *core.Simulation, character *core.Character) float64 {
		return character.Env.Raid.Parties[0].Players[0].(rogue.RogueAgent).GetRogue().DeathmantleBonus
	})
}

// What an aura changes. start starts it and returns it.
func gainOf(start func(*core.Simulation, *core.Character) *core.Aura, value func(*core.Character) float64) func(*core.Simulation, *core.Character) float64 {
	return func(sim *core.Simulation, character *core.Character) float64 {
		before := value(character)
		aura := start(sim, character)
		gain := value(character) - before
		aura.Deactivate(sim)
		return gain
	}
}

// Judgement of the Crusader takes the bonus of the set and the libram worn as it is cast.
func TestJudgementOfTheCrusaderTakesWornBonuses(t *testing.T) {
	const libramOfZeal = 27949
	player := paladinPlayer()
	player.Spec = &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}
	judgement := gainOf(func(sim *core.Simulation, character *core.Character) *core.Aura {
		spell := spellWith(character, func(spell *core.Spell) bool { return spell.Matches(paladin.SpellMaskJudgementOfTheCrusader) })
		spell.ApplyEffects(sim, character.CurrentTarget, spell)
		return character.CurrentTarget.GetAura("Improved Seal of the Crusader (Self)")
	}, func(character *core.Character) float64 {
		return character.CurrentTarget.PseudoStats.SchoolBonusSpellDamage[stats.SchoolIndexHoly]
	})
	checkSwappedSet(t, "Justicar Battlegear", player, setPieces(29073, 29075, 0, 0, 0), 219*0.15, judgement)
	checkSwappedSet(t, "Libram of Zeal", player, slotItems{rangedSlot: {Id: libramOfZeal}}, 47, judgement)
}

// Two pieces of Onslaught Armor add 170 health to Commanding Shout while they are worn, before the pull and in the fight.
func TestOnslaughtArmorInTheSwapSet(t *testing.T) {
	player := protWarriorPlayer()
	player.TalentsString = ""
	shout := func(sim *core.Simulation, character *core.Character) *core.Aura {
		spell := character.GetSpell(core.ActionID{SpellID: 469})
		spell.ApplyEffects(sim, &character.Unit, spell)
		return character.GetAuraByID(core.ActionID{SpellID: 469, Tag: 1})
	}
	health := func(character *core.Character) float64 { return character.GetStat(stats.Health) }
	set := setPieces(30974, 30980, 0, 0, 0)
	checkSwappedSet(t, "Onslaught Armor", player, set, 170, gainOf(shout, health))

	// A shout renewed in the set takes its bonus too.
	sim, character := newGearFight(player, nil, set)
	aura := shout(sim, character)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
	before := health(character)
	shout(sim, character)
	if gain := health(character) - before; !aura.IsActive() || gain != 170 {
		t.Errorf("renewing the shout in the set adds %.0f health, want 170", gain)
	}
}

// Four pieces of Gladiator's Vestments and five of Nightslayer Armor hold 10 more energy while they are worn. The swap grants
// none, and the swap back takes what is above the maximum.
func TestRogueMaximumEnergyInTheSwapSet(t *testing.T) {
	gladiators, nightslayer := setPieces(25830, 25832, 25831, 25834, 0), setPieces(16821, 16823, 16820, 16826, 16822)
	for name, set := range map[string]slotItems{"Gladiator's Vestments": gladiators, "Nightslayer Armor": nightslayer} {
		checkSwappedSet(t, name, roguePlayer(), set, 10, func(_ *core.Simulation, character *core.Character) float64 {
			return character.MaximumEnergy()
		})
		_, worn := newGearFight(roguePlayer(), set, nil)
		if energy := worn.CurrentEnergy(); energy != worn.MaximumEnergy() || energy < 110 {
			t.Errorf("%s: the fight starts with %.0f of %.0f energy", name, energy, worn.MaximumEnergy())
		}
	}
	sim, character := newGearFight(roguePlayer(), nil, gladiators)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
	full := character.MaximumEnergy()
	if energy := character.CurrentEnergy(); energy > full-10 {
		t.Errorf("the swap grants energy: %.0f of %.0f", energy, full)
	}
	character.AddEnergy(sim, 50, character.EnergyRefundMetrics)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Main)
	if energy := character.CurrentEnergy(); energy != full-10 {
		t.Errorf("%.0f energy after the swap back, want %.0f", energy, full-10)
	}
}

// Four pieces of Cryptstalker Armor give the hunter and the pet 50 attack power while they are worn.
func TestCryptstalkerArmorSwap(t *testing.T) {
	set := setPieces(22438, 22439, 22436, 22441, 0)
	player := hunterPlayer()
	buffs := func(_ *core.Simulation, character *core.Character) float64 {
		count := 0.0
		for _, unit := range []*core.Unit{&character.Unit, &character.Pets[0].Unit} {
			count += core.TernaryFloat64(unit.GetAura("Stalker's Ally").IsActive(), 1, 0)
		}
		return count
	}
	checkSwappedSet(t, "Cryptstalker Armor", player, set, 2, buffs)

	sim, character := newGearFight(player, set, setPieces(29081, 29084, 29082, 29085, 0))
	attackPower := character.GetStat(stats.AttackPower)
	if worn := buffs(sim, character); worn != 2 {
		t.Errorf("the worn set has %.0f of its 2 buffs up", worn)
	}
	character.GetAura("Stalker's Ally").Deactivate(sim)
	if gain := attackPower - character.GetStat(stats.AttackPower); gain < 50 {
		t.Errorf("the worn set gives %.0f attack power, want 50", gain)
	}
	character.GetAura("Stalker's Ally").Activate(sim)
	swapBeforePull(sim, character, proto.APLActionItemSwap_Swap1)
	if left := buffs(sim, character); left != 0 {
		t.Errorf("%.0f buffs stay after the set is swapped off", left)
	}
}

// Beast Lord Armor, Bold Armor and all of Cryptstalker Armor but its ring have no class restriction either.
func TestDungeonSetsOnOtherClasses(t *testing.T) {
	loadOnClasses(setPieces(28275, 27801, 28228, 27474, 27874), shamanPlayer(), paladinPlayer(), warriorPlayer())
	loadOnClasses(setPieces(28350, 27803, 28205, 27475, 27977), paladinPlayer())

	cryptstalker := setPieces(22438, 22439, 22436, 22441, 22437)
	cryptstalker[proto.ItemSlot_ItemSlotFeet] = &proto.ItemSpec{Id: 22440}
	cryptstalker[proto.ItemSlot_ItemSlotWaist] = &proto.ItemSpec{Id: 22442}
	cryptstalker[proto.ItemSlot_ItemSlotWrist] = &proto.ItemSpec{Id: 22443}
	loadOnClasses(cryptstalker, shamanPlayer(), paladinPlayer(), warriorPlayer())
}
