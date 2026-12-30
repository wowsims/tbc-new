//go:build with_db

package tbc_test

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/sim/warlock"
)

func init() {
	common.RegisterAllEffects()
	warlock.RegisterWarlock()
}

const (
	pendantOfAcumen, pendantOfMight, pendantOfResolve = 34678, 34679, 34680

	aldor, scryers = proto.ShattrathFaction_ShattrathFactionAldor, proto.ShattrathFaction_ShattrathFactionScryer
)

func newPendantFight(pendant int32, faction proto.ShattrathFaction) (*core.Simulation, *core.Character) {
	gear := core.EmptyItemSpecs()
	gear[proto.ItemSlot_ItemSlotNeck] = &proto.ItemSpec{Id: pendant}
	sim := core.NewTestSim(core.SinglePlayerRaidProto(&proto.Player{
		Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
		Spec:         &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}},
		Equipment:    &proto.EquipmentSpec{Items: gear},
		Rotation:     &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		ShattFaction: faction,
	}, nil, nil, nil), core.MakeSingleTargetEncounter(0))
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

// Whether a landed hit with the proc mask starts the proc, which casts the faction's spell. The pendant is off its ICD if ready.
func hitProcs(t *testing.T, sim *core.Simulation, character *core.Character, hit core.ProcMask, castID int32, ready bool) bool {
	t.Helper()
	id := core.ActionID{SpellID: castID}
	spell, buff := character.GetSpell(id), character.GetAuraByID(id)
	if ready {
		character.GetAura(character.Equipment.Neck().Name).Icd.Reset()
	}
	target := character.CurrentTarget
	before := int32(0)
	if spell == nil {
		buff.Deactivate(sim)
	} else {
		before = spell.SpellMetrics[target.UnitIndex].Casts
	}
	character.OnSpellHitDealt(sim, &core.Spell{Unit: &character.Unit, ProcMask: hit}, &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: 100})
	core.StepFor(t, sim, 2*core.SpellBatchWindow)
	return buff.IsActive() || spell != nil && spell.SpellMetrics[target.UnitIndex].Casts > before
}

// Each pendant casts the spell of the wearer's faction alone, at the chance and after the ICD the game files state.
func TestSunPendantProcs(t *testing.T) {
	const hits = 1000
	for _, tc := range []struct {
		pendant, equipSpell int32
		hit, otherHit       core.ProcMask
		casts               map[proto.ShattrathFaction]int32
	}{
		{pendantOfAcumen, 45481, core.ProcMaskSpellDamage, core.ProcMaskMeleeMHAuto, map[proto.ShattrathFaction]int32{aldor: 45479, scryers: 45429}},
		{pendantOfMight, 45482, core.ProcMaskMeleeMHAuto, core.ProcMaskSpellDamage, map[proto.ShattrathFaction]int32{aldor: 45480, scryers: 45428}},
		{pendantOfResolve, 45483, core.ProcMaskMeleeMHAuto, core.ProcMaskSpellDamage, map[proto.ShattrathFaction]int32{aldor: 45432, scryers: 45431}},
	} {
		for faction, castID := range tc.casts {
			t.Run(core.GetItemByID(tc.pendant).Name+"/"+faction.String(), func(t *testing.T) {
				sim, character := newPendantFight(tc.pendant, faction)
				other := core.ActionID{SpellID: tc.casts[scryers-faction]}
				if character.GetSpell(other) != nil || character.GetAuraByID(other) != nil {
					t.Errorf("the wearer has the other faction's spell %d", other.SpellID)
				}

				procs := 0
				for range hits {
					if hitProcs(t, sim, character, tc.hit, castID, true) {
						procs++
					}
				}
				chance := spelldata.MustFind(tc.equipSpell).StatedChance()
				if want, spread := hits*chance, 5*math.Sqrt(hits*chance*(1-chance)); chance == 0 || math.Abs(float64(procs)-want) > spread {
					t.Errorf("%d of %d hits proc, want %.0f ± %.0f", procs, hits, want, spread)
				}

				for !hitProcs(t, sim, character, tc.hit, castID, true) {
				}
				for range 100 {
					if hitProcs(t, sim, character, tc.hit, castID, false) {
						t.Fatal("a hit procs inside the ICD")
					}
				}
				for range 100 {
					if hitProcs(t, sim, character, tc.otherHit, castID, true) {
						t.Fatalf("a hit with the proc mask %d procs", tc.otherHit)
					}
				}
			})
		}
	}
}

// A buff gives the stats its spell states, for as long as it states.
func TestSunPendantBuffs(t *testing.T) {
	for _, tc := range []struct {
		pendant int32
		faction proto.ShattrathFaction
		buffID  int32
		stats   []stats.Stat
	}{
		{pendantOfAcumen, aldor, 45479, []stats.Stat{stats.SpellDamage, stats.HealingPower}},
		{pendantOfMight, aldor, 45480, []stats.Stat{stats.AttackPower, stats.RangedAttackPower}},
		{pendantOfResolve, aldor, 45432, []stats.Stat{stats.DodgeRating}},
		{pendantOfResolve, scryers, 45431, []stats.Stat{stats.ExpertiseRating}},
	} {
		sim, character := newPendantFight(tc.pendant, tc.faction)
		row := spelldata.MustFind(tc.buffID)
		buff := character.GetAuraByID(core.ActionID{SpellID: tc.buffID})
		before := character.GetStats()
		buff.Activate(sim)
		for _, stat := range tc.stats {
			want := row.EffectN(1).BaseValue()
			if got := character.GetStat(stat) - before[stat]; want == 0 || !core.WithinToleranceFloat64(want, got, 0.01) {
				t.Errorf("%s gives %v %s, want %v", row.Name, got, stat.StatName(), want)
			}
		}
		if got := buff.RemainingDuration(sim); got != row.Duration() {
			t.Errorf("%s lasts %s, want %s", row.Name, got, row.Duration())
		}
	}
}

// Arcane Bolt hits and crits as a spell and Arcane Strike as a melee ability, both for Arcane damage without spell power.
func TestSunPendantDamage(t *testing.T) {
	for _, tc := range []struct {
		pendant, spellID int32
		critMultiplier   float64
		dodged           bool
	}{
		{pendantOfAcumen, 45429, 1.5, false},
		{pendantOfMight, 45428, 2, true},
	} {
		sim, character := newPendantFight(tc.pendant, scryers)
		character.AddStatDynamic(sim, stats.SpellDamage, 1000)
		spell, damage := character.GetSpell(core.ActionID{SpellID: tc.spellID}), spelldata.MustFind(tc.spellID).DamageEffect()
		target := character.CurrentTarget
		if spell.SpellSchool != core.SpellSchoolArcane {
			t.Errorf("%d deals damage of school %d", tc.spellID, spell.SpellSchool)
		}
		metrics := &spell.SpellMetrics[target.UnitIndex]
		for range 500 {
			spell.Proc(sim, target)
		}
		if metrics.Misses == 0 || (metrics.Dodges > 0) != tc.dodged {
			t.Errorf("%d: %d misses and %d dodges in 500 casts, want misses, and dodges %v", tc.spellID, metrics.Misses, metrics.Dodges, tc.dodged)
		}
		for _, crits := range []bool{false, true} {
			spell.BonusHitPercent, spell.BonusExpertiseRating = 100, 10000
			spell.BonusCritPercent = core.TernaryFloat64(crits, 1000, -1000)
			highest := 0.0
			for range 500 {
				before := metrics.TotalDamage
				spell.Proc(sim, target)
				highest = max(highest, metrics.TotalDamage-before)
			}
			most := damage.Max() * core.TernaryFloat64(crits, tc.critMultiplier, 1)
			if highest > most+0.01 || highest < 0.95*most {
				t.Errorf("%d hits for up to %.1f with crits %v, want up to %.1f", tc.spellID, highest, crits, most)
			}
		}
	}
}

// Acumen and Might start only from damage. Resolve starts from a landed hit that deals none, as its proc flags say.
func TestSunPendantsThatNeedDamage(t *testing.T) {
	for _, tc := range []struct {
		pendant, castID int32
		hit             core.ProcMask
		needsDamage     bool
	}{
		{pendantOfAcumen, 45479, core.ProcMaskSpellDamage, true},
		{pendantOfMight, 45480, core.ProcMaskMeleeMHSpecial, true},
		{pendantOfResolve, 45432, core.ProcMaskMeleeMHSpecial, false},
	} {
		sim, character := newPendantFight(tc.pendant, aldor)
		trigger, buff := character.GetAura(character.Equipment.Neck().Name), character.GetAuraByID(core.ActionID{SpellID: tc.castID})
		// Whether one of 100 events starts the buff.
		starts := func(event func()) bool {
			for range 100 {
				trigger.Icd.Reset()
				event()
				core.StepFor(t, sim, 2*core.SpellBatchWindow)
			}
			return buff.IsActive()
		}
		if starts(func() {
			character.OnSpellHitDealt(sim, &core.Spell{Unit: &character.Unit, ProcMask: tc.hit}, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit})
		}) == tc.needsDamage {
			t.Errorf("%s starts from a hit without damage: %v, want %v", trigger.Label, tc.needsDamage, !tc.needsDamage)
		}
		buff.Deactivate(sim)
		heal, healed := &core.Spell{Unit: &character.Unit, ProcMask: core.ProcMaskSpellHealing}, &core.SpellResult{Target: &character.Unit, Outcome: core.OutcomeHit, Damage: 100}
		if starts(func() { character.OnHealDealt(sim, heal, healed); character.OnPeriodicHealDealt(sim, heal, healed) }) {
			t.Errorf("%s starts from a heal", trigger.Label)
		}
	}

	sim, character := newPendantFight(pendantOfAcumen, aldor)
	dot, tick := &core.Spell{Unit: &character.Unit, ProcMask: core.ProcMaskSpellDamage}, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100}
	for range 100 {
		character.GetAura(character.Equipment.Neck().Name).Icd.Reset()
		character.OnPeriodicDamageDealt(sim, dot, tick)
	}
	core.StepFor(t, sim, 2*core.SpellBatchWindow)
	if !character.GetAuraByID(core.ActionID{SpellID: 45479}).IsActive() {
		t.Error("the ticks of a damage spell do not start Acumen")
	}
}
