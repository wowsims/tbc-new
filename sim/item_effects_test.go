//go:build with_db

package sim

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

type slotItems map[proto.ItemSlot]*proto.ItemSpec

const mainHandSlot, offHandSlot, rangedSlot = proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand, proto.ItemSlot_ItemSlotRanged

// A fight at its start, with the given items worn and the others in the swap set.
func newGearFight(player *proto.Player, gear, swap slotItems) (*core.Simulation, *core.Character) {
	return newGearFightOn(player, gear, swap, core.NewDefaultTarget())
}

func newGearFightOn(player *proto.Player, gear, swap slotItems, targets ...*proto.Target) (*core.Simulation, *core.Character) {
	specs := func(items slotItems) []*proto.ItemSpec {
		specs := make([]*proto.ItemSpec, rangedSlot+1)
		for i := range specs {
			specs[i] = &proto.ItemSpec{}
			if item := items[proto.ItemSlot(i)]; item != nil {
				specs[i] = item
			}
		}
		return specs
	}
	player.Equipment = &proto.EquipmentSpec{Items: specs(gear)}
	player.EnableItemSwap, player.ItemSwap = swap != nil, &proto.ItemSwap{Items: specs(swap)}
	if player.Rotation == nil {
		player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
	}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: targets},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

func warriorPlayer() *proto.Player {
	return &proto.Player{
		Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc,
		Spec: &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
	}
}

// Commendation of Kael'thas raises dodge when a melee hit leaves its wearer below 35% health. Hits before that one do
// not start its cooldown.
func TestCommendationOfKaelthas(t *testing.T) {
	sim, character := newGearFight(warriorPlayer(), slotItems{proto.ItemSlot_ItemSlotTrinket1: {Id: 34473}}, nil)
	buff := character.GetAura("Evasive Maneuvers")
	swing := sim.Encounter.ActiveTargetUnits[0].AutoAttacks.MHAuto()

	hitTo := func(healthPercent float64) {
		damage := character.CurrentHealth() - healthPercent*character.MaxHealth()
		character.OnSpellHitTaken(sim, swing, &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeHit, Damage: damage})
	}
	for _, step := range []struct {
		healthPercent float64
		want          bool
	}{{0.9, false}, {0.4, false}, {0.3, true}} {
		hitTo(step.healthPercent)
		if buff.IsActive() != step.want {
			t.Errorf("after a hit to %v%% health the buff is active: %v, want %v", step.healthPercent*100, buff.IsActive(), step.want)
		}
	}
	buff.Deactivate(sim)
	sim.CurrentTime += time.Second * 29
	if hitTo(0.2); buff.IsActive() {
		t.Error("the buff procs again within 30 seconds")
	}
	sim.CurrentTime += time.Second
	if hitTo(0.1); !buff.IsActive() {
		t.Error("the buff does not proc again after 30 seconds")
	}
}

// Hand of Justice gives extra attacks with any melee weapon in either hand.
func TestHandOfJusticeWithoutSword(t *testing.T) {
	const handOfJustice = 11815
	sim, character := newGearFight(warriorPlayer(), slotItems{
		proto.ItemSlot_ItemSlotTrinket1: {Id: handOfJustice}, mainHandSlot: {Id: dragonmaw}, offHandSlot: {Id: dragonmaw},
	}, nil)
	mainHand, offHand := character.AutoAttacks.MHAuto(), character.AutoAttacks.OHAuto()
	extraAttacks := 0
	character.GetSpell(mainHand.ActionID.WithTag(handOfJustice)).ApplyEffects = func(*core.Simulation, *core.Unit, *core.Spell) { extraAttacks++ }

	for hand, swing := range map[string]*core.Spell{"main": mainHand, "off": offHand} {
		extraAttacks = 0
		for range 2000 {
			sim.CurrentTime += time.Second * 3
			character.OnSpellHitDealt(sim, swing, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
		if extraAttacks == 0 {
			t.Errorf("no extra attack on 2000 hits of a mace in the %s hand", hand)
		}
	}
}

// A proc bound to certain weapons rolls on the hits of the hands that hold them after a swap, and on no others.
func TestProcFollowsSwappedWeapons(t *testing.T) {
	const warglaiveMH, warglaiveOH, blinkstrike = 32837, 32838, 31332
	item := func(id int32) *proto.ItemSpec { return &proto.ItemSpec{Id: id} }

	for _, tc := range []struct {
		name, aura       string
		mainHand         int32
		offHand          int32
		procsMH, procsOH bool
	}{
		{"Twin Blades of Azzinoth", "The Twin Blades of Azzinoth 2P", warglaiveMH, warglaiveOH, true, true},
		{"Blinkstrike in the main hand", "Blinkstrike", blinkstrike, dragonmaw, true, false},
		{"Blinkstrike in the off hand", "Blinkstrike", dragonmaw, blinkstrike, false, true},
	} {
		weapons := slotItems{mainHandSlot: item(tc.mainHand), offHandSlot: item(tc.offHand)}
		maces := slotItems{mainHandSlot: item(dragonmaw), offHandSlot: item(dragonmaw)}
		for _, wornFirst := range []bool{false, true} {
			name := tc.name + ", swapped in"
			gear, swap := maces, weapons
			if wornFirst {
				name = tc.name + ", swapped out"
				gear, swap = weapons, maces
			}
			t.Run(name, func(t *testing.T) {
				sim, character := newGearFight(warriorPlayer(), gear, swap)
				aura := character.GetAura(tc.aura)

				check := func(when string, held bool) {
					t.Helper()
					for hand, want := range map[core.ProcMask]bool{core.ProcMaskMeleeMHAuto: tc.procsMH, core.ProcMaskMeleeOHAuto: tc.procsOH} {
						if got := aura.IsActive() && aura.Dpm.Chance(hand, sim) > 0; got != (want && held) {
							t.Errorf("%s: a hit with proc mask %d can proc: %v, want %v", when, hand, got, want && held)
						}
					}
				}
				check("before the swap", wornFirst)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				check("after the swap", !wornFirst)
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
				check("after the swap back", wornFirst)
			})
		}
	}
}

// A ranged proc that cannot crit never crits.
func TestRangedNoCritOutcome(t *testing.T) {
	sim, character := newGearFight(&proto.Player{
		Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
		Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}},
	}, slotItems{rangedSlot: {Id: 28772}}, nil)
	shot := character.AutoAttacks.RangedAuto()
	shot.BonusCritPercent, shot.BonusHitPercent = 100, 100

	outcome := shared.GetOutcome(shot, shared.OutcomeRangedNoCrit)
	for range 100 {
		if result := shot.CalcOutcome(sim, character.CurrentTarget, outcome); !result.Outcome.Matches(core.OutcomeHit) {
			t.Fatalf("the shot's outcome is %s, want a hit", result.Outcome)
		}
	}
}

// The Moonfire bonus of the Idol of the Moon comes and goes with the idol.
func TestIdolOfTheMoonSwap(t *testing.T) {
	const idolOfTheMoon, idolOfTheAvenger = 23197, 31025
	sim, character := newGearFight(&proto.Player{
		Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren,
		Spec: &proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}}}},
	}, slotItems{rangedSlot: {Id: idolOfTheMoon}}, slotItems{rangedSlot: {Id: idolOfTheAvenger}})
	aura := character.GetAura("Improved Moonfire")

	if !aura.IsActive() {
		t.Error("the worn idol gives no bonus")
	}
	character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	if aura.IsActive() {
		t.Error("the idol still gives its bonus after it was swapped out")
	}
}

// Warp Slicer and Devastation give the same buff, so one can be worn with the other in the swap set.
func TestWarpSlicerWithDevastation(t *testing.T) {
	const warpSlicer, devastation = 30311, 30316
	for _, tc := range []struct{ worn, swapped int32 }{{warpSlicer, devastation}, {devastation, warpSlicer}} {
		sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: tc.worn}}, slotItems{mainHandSlot: {Id: tc.swapped}})
		buff := character.GetAura("Speed Infusion")
		buff.Deactivate(sim)
		haste, movement := character.TotalMeleeHasteMultiplier(), character.GetMovementSpeed()
		buff.Activate(sim)
		if got := character.TotalMeleeHasteMultiplier() / haste; !core.WithinToleranceFloat64(1.2, got, 1e-9) {
			t.Errorf("%d worn: %v times the attack speed, want 1.2", tc.worn, got)
		}
		if got := character.GetMovementSpeed() / movement; !core.WithinToleranceFloat64(1.5, got, 1e-9) {
			t.Errorf("%d worn: %v times the movement speed, want 1.5", tc.worn, got)
		}
	}
}

// Hits of the enchanted weapon roll the melee half of Deathfrost at 2 procs per minute with no cooldown (EV-0048).
// With that weapon swapped out both halves stop.
func TestDeathfrostFollowsItsWeapon(t *testing.T) {
	const deathfrost, hits = 3273, 40000
	plain, enchanted := &proto.ItemSpec{Id: dragonmaw}, &proto.ItemSpec{Id: dragonmaw, Enchant: deathfrost}
	for _, tc := range []struct {
		name              string
		gear              slotItems
		mainHand, offHand bool
	}{
		{"main hand", slotItems{mainHandSlot: enchanted, offHandSlot: plain}, true, false},
		{"off hand", slotItems{mainHandSlot: plain, offHandSlot: enchanted}, false, true},
		{"both hands", slotItems{mainHandSlot: enchanted, offHandSlot: enchanted}, true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, character := newGearFight(warriorPlayer(), tc.gear, slotItems{mainHandSlot: plain, offHandSlot: plain})
			character.AutoAttacks.CancelAutoSwing(sim) // Only the hits below may proc.
			want := 2 * character.AutoAttacks.MH().SwingSpeed / 60 * hits
			check := func(when, hand string, swing *core.Spell, procs bool) {
				got := float64(deathfrostProcs(sim, character, func() {
					for range hits {
						character.OnSpellHitDealt(sim, swing, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
					}
				}))
				if want := core.Ternary(procs, want, 0); math.Abs(got-want) > 5*math.Sqrt(want) {
					t.Errorf("%s: %d hits of the %s: %v procs, want about %v", when, hits, hand, got, want)
				}
			}
			check("worn", "main hand", character.AutoAttacks.MHAuto(), tc.mainHand)
			check("worn", "off hand", character.AutoAttacks.OHAuto(), tc.offHand)

			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			character.AutoAttacks.CancelAutoSwing(sim)
			check("swapped out", "main hand", character.AutoAttacks.MHAuto(), false)
			check("swapped out", "off hand", character.AutoAttacks.OHAuto(), false)
			if character.GetAura("Enchant Weapon - Deathfrost (Spell)").IsActive() {
				t.Error("spells still roll after the swap")
			}
		})
	}
}

// The other half of Deathfrost hears spell hits and every damage tick, one laid by a proc too, and procs once in 25 s.
// A proc of the weapon does not start that cooldown (EV-0048).
func TestDeathfrostOnSpells(t *testing.T) {
	const deathfrost, thunderClap = 3273, 25264
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: dragonmaw, Enchant: deathfrost}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim) // Only the hits below may proc.
	result := &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100}
	hit := func(spell *core.Spell) func() { return func() { character.OnSpellHitDealt(sim, spell, result) } }
	tick := func(spell *core.Spell) func() { return func() { character.OnPeriodicDamageDealt(sim, spell, result) } }
	magic := &core.Spell{ProcMask: core.ProcMaskSpellDamage}
	bleedOfAProc := &core.Spell{Flags: core.SpellFlagProc} // Deep Wounds
	magicProc := &core.Spell{ProcMask: core.ProcMaskSpellDamage, Flags: core.SpellFlagProc}

	for _, tc := range []struct {
		name string
		roll func()
		wait time.Duration
		want int32
	}{
		{"resisted ticks", func() {
			character.OnPeriodicDamageDealt(sim, magic, &core.SpellResult{Target: result.Target, Outcome: core.OutcomeMiss})
		}, 0, 0},
		{"spell hits", hit(magic), 0, 1},
		{"ticks 20 s later", tick(bleedOfAProc), 20 * time.Second, 0},
		{"ticks 26 s later", tick(bleedOfAProc), 6 * time.Second, 1},
		{"hits of a proc", hit(magicProc), 26 * time.Second, 0},
		{"Thunder Clap", hit(character.GetSpell(core.ActionID{SpellID: thunderClap})), 0, 0},
	} {
		stepFor(sim, tc.wait)
		if got := deathfrostProcs(sim, character, func() {
			for range 100 {
				tc.roll()
			}
		}); got != tc.want {
			t.Errorf("100 %s: %d procs, want %d", tc.name, got, tc.want)
		}
	}
	if got := deathfrostProcs(sim, character, func() {
		for range 1000 {
			hit(character.AutoAttacks.MHAuto())()
		}
	}); got < 2 {
		t.Fatalf("1000 weapon hits: %d procs", got)
	}
	if got := deathfrostProcs(sim, character, func() {
		for range 100 {
			hit(magic)()
		}
	}); got != 1 {
		t.Errorf("100 spell hits right after a weapon proc: %d procs, want 1", got)
	}
}

// Once ready, a spell hit procs Deathfrost half the time (EV-0048).
func TestDeathfrostSpellChance(t *testing.T) {
	const deathfrost, fights = 3273, 200
	procs := int32(0)
	for range fights {
		sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: dragonmaw, Enchant: deathfrost}}, nil)
		character.AutoAttacks.CancelAutoSwing(sim) // Only the hit below may proc.
		procs += deathfrostProcs(sim, character, func() {
			character.OnSpellHitDealt(sim, &core.Spell{ProcMask: core.ProcMaskSpellDamage}, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit})
		})
	}
	if procs < 65 || procs > 135 {
		t.Errorf("one spell hit in each of %d fights: %d procs, want about half", fights, procs)
	}
}

// The hits of a shaman's fire totems do not proc Deathfrost (EV-0048).
func TestDeathfrostIgnoresFireTotems(t *testing.T) {
	const deathfrost, searingTotem, magmaTotem = 3273, 25530, 25550
	for _, spellID := range []int32{searingTotem, magmaTotem} {
		for range 3 {
			sim, character := newGearFight(&proto.Player{
				Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
				Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
			}, slotItems{mainHandSlot: {Id: dragonmaw, Enchant: deathfrost}}, nil)
			character.AutoAttacks.CancelAutoSwing(sim) // Only the totem may hit.
			totem := character.GetSpell(core.ActionID{SpellID: spellID})
			procs := deathfrostProcs(sim, character, func() {
				totem.Cast(sim, character.CurrentTarget)
				stepFor(sim, 20*time.Second)
			})
			if damage := totem.SpellMetrics[character.CurrentTarget.UnitIndex].TotalDamage; procs != 0 || damage == 0 {
				t.Errorf("totem %d: %d procs and %.0f damage, want no proc and some damage", spellID, procs, damage)
			}
		}
	}
}

// Deathfrost slows its target's swings by 15% and adds nothing to Thunder Clap's 10% (EV-0048).
func TestDeathfrostSlow(t *testing.T) {
	const deathfrost = 3273
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: dragonmaw, Enchant: deathfrost}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim) // Only the auras below slow the target.
	target := character.CurrentTarget
	base, cast, shot := target.PseudoStats.AttackSpeedMultiplier, target.PseudoStats.CastSpeedMultiplier, target.PseudoStats.RangedSpeedMultiplier
	slow, thunderClap := target.GetAura("Deathfrost"), target.GetAura("ThunderClap-0")
	check := func(when string, attack, casts float64) {
		if got := base / target.PseudoStats.AttackSpeedMultiplier; !core.WithinToleranceFloat64(attack, got, 1e-9) {
			t.Errorf("%s: swings take %v times as long, want %v", when, got, attack)
		}
		if got := cast / target.PseudoStats.CastSpeedMultiplier; !core.WithinToleranceFloat64(casts, got, 1e-9) {
			t.Errorf("%s: casts take %v times as long, want %v", when, got, casts)
		}
		if got := shot / target.PseudoStats.RangedSpeedMultiplier; !core.WithinToleranceFloat64(casts, got, 1e-9) {
			t.Errorf("%s: shots take %v times as long, want %v", when, got, casts)
		}
	}
	thunderClap.Activate(sim)
	check("Thunder Clap", 1.1, 1)
	slow.Activate(sim)
	check("with Deathfrost", 1.15, 1.15)
	slow.Deactivate(sim)
	check("Deathfrost gone", 1.1, 1)
}

func deathfrostProcs(sim *core.Simulation, character *core.Character, roll func()) int32 {
	metrics := &character.GetSpell(core.ActionID{SpellID: 46579}).SpellMetrics[character.CurrentTarget.UnitIndex]
	before := metrics.Casts
	roll()
	stepFor(sim, time.Second/2)
	return metrics.Casts - before
}

func stepFor(sim *core.Simulation, d time.Duration) {
	for end := sim.CurrentTime + d; sim.CurrentTime < end; {
		sim.Step()
	}
}

// Four pieces of Wastewalker Armor or Doomplate Battlegear proc from melee hits that land, and from nothing else.
func TestHeroicResolutionProcs(t *testing.T) {
	const thunderClap = 25264
	for name, pieces := range map[string][4]int32{
		"Wastewalker Armor":    {28224, 27797, 28264, 27837},
		"Doomplate Battlegear": {28225, 27771, 28403, 27870},
	} {
		sim, character := newGearFight(warriorPlayer(), slotItems{
			proto.ItemSlot_ItemSlotHead: {Id: pieces[0]}, proto.ItemSlot_ItemSlotShoulder: {Id: pieces[1]},
			proto.ItemSlot_ItemSlotChest: {Id: pieces[2]}, proto.ItemSlot_ItemSlotLegs: {Id: pieces[3]}, mainHandSlot: {Id: dragonmaw},
		}, nil)
		character.AutoAttacks.CancelAutoSwing(sim) // Only the hits below may proc.
		buff := character.GetAura("Heroic Resolution")
		for _, tc := range []struct {
			hit     string
			spell   *core.Spell
			outcome core.HitOutcome
			want    bool
		}{
			{"swing that misses", character.AutoAttacks.MHAuto(), core.OutcomeMiss, false},
			{"Thunder Clap", character.GetSpell(core.ActionID{SpellID: thunderClap}), core.OutcomeHit, false},
			{"swing that hits", character.AutoAttacks.MHAuto(), core.OutcomeHit, true},
		} {
			buff.Deactivate(sim)
			for range 1000 {
				character.OnSpellHitDealt(sim, tc.spell, &core.SpellResult{Target: character.CurrentTarget, Outcome: tc.outcome, Damage: 100})
			}
			for end := sim.CurrentTime + time.Second; sim.CurrentTime < end; {
				sim.Step()
			}
			if buff.IsActive() != tc.want {
				t.Errorf("%s: after a thousand of a %s the buff is active: %v, want %v", name, tc.hit, buff.IsActive(), tc.want)
			}
		}
	}
}
