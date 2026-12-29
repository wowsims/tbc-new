package mage

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func newTestMage(talents string) (*core.Simulation, *Mage) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll,
			Spec:          &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
			TalentsString: talents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(MageAgent).GetMage()
}

// The place of a talent in its tree, counted from 1.
func talent(place int, points string) string { return strings.Repeat("0", place-1) + points }

// Arcane Concentration (12577) procs at most once a second.
func TestArcaneConcentrationCooldown(t *testing.T) {
	sim, mage := newTestMage(talent(6, "5"))
	hit := func() {
		mage.OnSpellHitDealt(sim, mage.FireBlast, &core.SpellResult{Target: mage.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
	}
	for range 1000 {
		if hit(); mage.ClearCasting.IsActive() {
			break
		}
	}
	if !mage.ClearCasting.IsActive() {
		t.Fatal("1000 hits gave no Clearcasting")
	}
	mage.ClearCasting.Deactivate(sim)
	for range 1000 {
		hit()
	}
	if mage.ClearCasting.IsActive() {
		t.Error("Clearcasting comes again within the same second")
	}
	sim.CurrentTime += time.Second
	for range 1000 {
		hit()
	}
	if !mage.ClearCasting.IsActive() {
		t.Error("Clearcasting does not come again after a second")
	}
}

func TestIcyVeinsCost(t *testing.T) {
	sim, mage := newTestMage("--" + talent(9, "1"))
	before := mage.CurrentMana()
	if !mage.IcyVeins.Cast(sim, mage.CurrentTarget) {
		t.Fatal("Icy Veins was not cast")
	}
	// The row's cost is 3% of base mana.
	if got, want := before-mage.CurrentMana(), mage.BaseMana*0.03; !core.WithinToleranceFloat64(want, got, 1) {
		t.Errorf("Icy Veins cost %0.1f mana, want %0.1f", got, want)
	}
}

func TestFireBlastMakesThreat(t *testing.T) {
	sim, mage := newTestMage("")
	result := mage.FireBlast.CalcDamage(sim, mage.CurrentTarget, 100, mage.FireBlast.OutcomeAlwaysHit)
	mage.FireBlast.DealDamage(sim, result)
	if threat := mage.FireBlast.SpellMetrics[mage.CurrentTarget.UnitIndex].TotalThreat; threat != result.Damage || threat == 0 {
		t.Errorf("Fire Blast made %v threat for %v damage", threat, result.Damage)
	}
}

// Improved Frost Nova (11165, 12475) shortens the cooldown, 2 sec per point.
func TestImprovedFrostNova(t *testing.T) {
	_, plain := newTestMage("")
	_, talented := newTestMage("--" + talent(6, "2"))
	frostNova := core.ActionID{SpellID: frostNovaRank.SpellID}
	before, after := plain.GetSpell(frostNova), talented.GetSpell(frostNova)
	if got := before.CD.Duration - after.CD.Duration; got != 4*time.Second {
		t.Errorf("the cooldown is %s shorter, want 4s", got)
	}
	if after.DefaultCast.CastTime != before.DefaultCast.CastTime {
		t.Errorf("the cast time changed from %s to %s", before.DefaultCast.CastTime, after.DefaultCast.CastTime)
	}
}

// Frost Nova (27088) gains 4.3% of spell damage.
func TestFrostNovaCoefficient(t *testing.T) {
	_, mage := newTestMage("")
	frostNova := mage.GetSpell(core.ActionID{SpellID: frostNovaRank.SpellID})
	if got, want := frostNova.BonusCoefficient, frostNovaRank.Direct.BonusCoefficient(); got != want || got > 0.05 {
		t.Errorf("Frost Nova's coefficient is %v, want %v", got, want)
	}
}

// Every Fire spell of the mage ignites with a crit, and none without one.
func TestIgniteAfterEveryFireSpell(t *testing.T) {
	// Pyroblast, Blast Wave, Dragon's Breath and Ignite are the 8th, 15th, 22nd and 3rd Fire talents.
	sim, mage := newTestMage("-" + "0010000100000010000001")
	for name, spellID := range map[string]int32{
		"Fireball": fireballRank.SpellID, "Fire Blast": fireBlastRank.SpellID, "Flamestrike": 27086, "Scorch": scorchRank.SpellID,
		"Pyroblast": pyroblastRank.SpellID, "Blast Wave": blastWaveRank.SpellID, "Dragon's Breath": dragonsBreathRank.SpellID,
	} {
		spell := mage.GetSpell(core.ActionID{SpellID: spellID})
		ignite := mage.Ignite.Dot(mage.CurrentTarget)
		for outcome, want := range map[core.HitOutcome]bool{core.OutcomeHit: false, core.OutcomeCrit: true} {
			mage.OnSpellHitDealt(sim, spell, &core.SpellResult{Target: mage.CurrentTarget, Outcome: outcome, Damage: 1000})
			if got := ignite.IsActive(); got != want {
				t.Errorf("%s with outcome %v: Ignite active %v, want %v", name, outcome, got, want)
			}
			ignite.Deactivate(sim)
		}
	}
}

// Clearcasting (12536) pays for the mage's next damage spell and for nothing else. A hit of any damage spell can bring it.
func TestClearcastingCoversEveryDamageSpell(t *testing.T) {
	// Arcane Concentration is the 6th Arcane talent. Pyroblast, Blast Wave and Dragon's Breath are the 8th, 15th and 22nd Fire talents,
	// Icy Veins the 9th Frost talent.
	sim, mage := newTestMage(talent(6, "5") + "-0000000100000010000001-" + talent(9, "1"))
	paid := 0
	for _, spell := range mage.Spellbook {
		if !spell.ProcMask.Matches(core.ProcMaskSpellDamage) {
			continue
		}
		mage.ClearCasting.Deactivate(sim)
		sim.CurrentTime += time.Second // The proc's cooldown.
		for range 1000 {
			mage.OnSpellHitDealt(sim, spell, &core.SpellResult{Target: mage.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		}
		// The start of Arcane Missiles rolls for the whole channel.
		if got, want := mage.ClearCasting.IsActive(), !spell.Matches(MageSpellArcaneMissilesTick); got != want {
			t.Errorf("1000 hits of %s gave Clearcasting: %v, want %v", spell.ActionID, got, want)
		}
	}
	for _, spell := range mage.Spellbook {
		if spell.Cost == nil {
			continue
		}
		mage.ClearCasting.Activate(sim)
		sim.CurrentTime += time.Second // A cast at the time of the proc does not use it up.
		free := spell.Cost.GetCurrentCost() == 0
		mage.OnCastComplete(sim, spell)
		used := !mage.ClearCasting.IsActive()
		if want := spell.ProcMask.Matches(core.ProcMaskSpellDamage); free != want || used != want {
			t.Errorf("%s: free %v and uses Clearcasting up %v, want both %v", spell.ActionID, free, used, want)
		} else if want {
			paid++
		}
	}
	if paid == 0 {
		t.Error("no damage spell has a cost")
	}
	mage.ClearCasting.Deactivate(sim)
	for _, spell := range mage.Spellbook {
		if spell.Cost != nil && !core.WithinToleranceFloat64(float64(spell.Cost.BaseCost), spell.Cost.GetCurrentCost(), 0.001) {
			t.Errorf("%s costs %v after Clearcasting, want %v", spell.ActionID, spell.Cost.GetCurrentCost(), spell.Cost.BaseCost)
		}
	}
}

// Arcane Power (12042) raises the cost of the damage spells its row names by 30%, and no other cost.
func TestArcanePowerCost(t *testing.T) {
	// Arcane Power is the 20th Arcane talent, Icy Veins the 9th Frost talent.
	sim, mage := newTestMage(talent(20, "1") + "--" + talent(9, "1"))
	mage.ArcanePowerAura.Activate(sim)
	for _, spell := range mage.Spellbook {
		if spell.Cost == nil {
			continue
		}
		want := float64(spell.Cost.BaseCost)
		if spell.ProcMask.Matches(core.ProcMaskSpellDamage) {
			want *= 1.3
		}
		if got := spell.Cost.GetCurrentCost(); !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%s costs %v under Arcane Power, want %v", spell.ActionID, got, want)
		}
	}
}
