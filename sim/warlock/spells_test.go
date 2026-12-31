package warlock

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func newTestWarlock(talents string, summon proto.WarlockOptions_Summon) (*core.Simulation, *Warlock) {
	return newTestWarlockAgainst(talents, summon, core.NewDefaultTarget())
}

func newTestWarlockAgainst(talents string, summon proto.WarlockOptions_Summon, targets ...*proto.Target) (*core.Simulation, *Warlock) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class:         proto.Class_ClassWarlock,
			Race:          proto.Race_RaceOrc,
			TalentsString: talents,
			Equipment:     core.GetGearSet("../../ui/specs/warlock/dps/gear_sets", "preraid").GearSet,
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{
				Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{Summon: summon}},
			}},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: targets},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*Warlock)
}

func TestEmpoweredCorruptionWithoutImprovedCorruption(t *testing.T) {
	coefficient := func(talents string) float64 {
		_, warlock := newTestWarlock(talents, proto.WarlockOptions_NoSummon)
		return warlock.Corruption.Dot(warlock.CurrentTarget).BonusCoefficient
	}
	// Empowered Corruption is the 12th Affliction talent. Its 12/24/36% are over all six ticks.
	base := coefficient("")
	for points, want := range map[string]float64{"1": 0.02, "2": 0.04, "3": 0.06} {
		if got := coefficient("00000000000"+points) - base; !core.WithinToleranceFloat64(want, got, 0.0001) {
			t.Errorf("%s points: tick coefficient +%0.4f, want +%0.2f", points, got, want)
		}
	}
}

// Three points of Demonic Knowledge give the warlock 12% of the demon's Stamina and Intellect as spell damage, in every iteration.
func TestDemonicKnowledgeInEveryIteration(t *testing.T) {
	spellDamage := func(talents string) (values []float64) {
		sim, warlock := newTestWarlock(talents, proto.WarlockOptions_Felguard)
		for range 3 {
			sim.PrePull()
			values = append(values, warlock.GetStat(stats.SpellDamage))
			for !sim.Step() {
			}
			sim.Cleanup()
			sim.Reset()
		}
		return values
	}
	without, with := spellDamage(""), spellDamage("-00000000000000000003")
	for i := range with {
		if got := with[i] - without[i]; got < 50 || !core.WithinToleranceFloat64(with[0]-without[0], got, 1e-9) {
			t.Errorf("iteration %d: %.2f spell damage from the talent, want the first one's %.2f", i+1, got, with[0]-without[0])
		}
	}
}

func TestSearingPainAndShadowburnFields(t *testing.T) {
	// Shadowburn is the 8th Destruction talent.
	_, warlock := newTestWarlock("--00000001", proto.WarlockOptions_NoSummon)
	if warlock.SearingPain == nil || warlock.SearingPain.SpellID != searingPainRank.SpellID {
		t.Errorf("SearingPain holds %v", warlock.SearingPain)
	}
	if warlock.Shadowburn == nil || warlock.Shadowburn.SpellID != shadowBurnRank.SpellID {
		t.Errorf("Shadowburn holds %v", warlock.Shadowburn)
	}
}

func TestBaneShortensSoulFireOnce(t *testing.T) {
	// Bane is the 3rd Destruction talent.
	_, warlock := newTestWarlock("--005", proto.WarlockOptions_NoSummon)
	if got, want := warlock.Soulfire.DefaultCast.CastTime, 4*time.Second; got != want {
		t.Errorf("Soul Fire casts for %s with 5/5 Bane, want %s", got, want)
	}
}

func TestDrainLifeDealsMisses(t *testing.T) {
	sim, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	missed := int32(0)
	listener := warlock.Corruption.Dot(target)
	listener.OnSpellHitTaken = func(_ *core.Aura, _ *core.Simulation, spell *core.Spell, result *core.SpellResult) {
		if spell == warlock.DrainLife && !result.Landed() {
			missed++
		}
	}
	listener.Apply(sim)

	for range 100 {
		warlock.DrainLife.SkipCastAndApplyEffects(sim, target)
	}
	if misses := warlock.DrainLife.SpellMetrics[target.UnitIndex].Misses; misses == 0 || missed != misses {
		t.Errorf("%d of %d misses dealt", missed, misses)
	}
}

// A dot on the target and the same dot cast again now deal the same tick, but for the chance to miss.
func TestExpectedDotTickMatchesTheSnapshot(t *testing.T) {
	// Siphon Life and Unstable Affliction are the 14th and 21st Affliction talents.
	sim, warlock := newTestWarlock("000000000000010000001", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	for name, spell := range map[string]*core.Spell{
		"Corruption":          warlock.Corruption,
		"Siphon Life":         warlock.SiphonLife,
		"Immolate":            warlock.Immolate.RelatedDotSpell,
		"Unstable Affliction": warlock.UnstableAffliction,
		"Curse of Agony":      warlock.CurseOfAgony,
		"Curse of Doom":       warlock.CurseOfDoom,
	} {
		spell.Flags |= core.SpellFlagIgnoreResists // Both sides roll their own partial resist.
		spell.Dot(target).Apply(sim)
		snapshot := spell.ExpectedTickDamageFromCurrentSnapshot(sim, target)
		hitChance := 1 - spell.SpellChanceToMiss(warlock.AttackTables[target.UnitIndex])
		if got, want := spell.ExpectedTickDamage(sim, target), snapshot*hitChance; !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%s: a new cast expects %0.2f, want %0.2f, the snapshot at %0.0f%% to hit", name, got, want, hitChance*100)
		}
	}
}

// Every hit of the Felguard gives 5% attack power for 10 sec, up to 10 times.
func TestDemonicFrenzyStacks(t *testing.T) {
	// Summon Felguard is the 22nd Demonology talent.
	sim, warlock := newTestWarlock("-0000000000000000000001", proto.WarlockOptions_Felguard)
	pet := warlock.Felguard
	frenzy := pet.GetAura("Demonic Frenzy")
	stepTo := func(end time.Duration) {
		core.StepFor(t, sim, end-sim.CurrentTime)
	}

	sim.PrePull()
	stepTo(0)
	base := pet.GetStat(stats.AttackPower)
	for sim.CurrentTime < 40*time.Second && frenzy.GetStacks() < 3 {
		sim.Step()
	}
	if got, want := pet.GetStat(stats.AttackPower), base*1.15; frenzy.GetStacks() != 3 || !core.WithinToleranceFloat64(want, got, 1) {
		t.Fatalf("%d stacks and %0.0f attack power, want 3 and %0.0f", frenzy.GetStacks(), got, want)
	}
	stepTo(40 * time.Second)
	if got, want := pet.GetStat(stats.AttackPower), base*1.5; frenzy.GetStacks() != 10 || !core.WithinToleranceFloat64(want, got, 1) {
		t.Errorf("%d stacks and %0.0f attack power after 40 sec, want 10 and %0.0f", frenzy.GetStacks(), got, want)
	}

	pet.AutoAttacks.CancelAutoSwing(sim)
	pet.AutoCastAbilities = nil
	stepTo(sim.CurrentTime + 11*time.Second)
	if got := pet.GetStat(stats.AttackPower); frenzy.IsActive() || got != base {
		t.Errorf("active %v with %0.0f attack power 11 sec after the last hit, want %0.0f", frenzy.IsActive(), got, base)
	}
}

// Siphon Life is the 14th Affliction talent.
func TestSiphonLifeNeedsItsTalentAndMana(t *testing.T) {
	if _, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon); warlock.SiphonLife != nil {
		t.Error("a warlock without the talent has Siphon Life")
	}
	sim, warlock := newTestWarlock("00000000000001", proto.WarlockOptions_NoSummon)
	before := warlock.CurrentMana()
	if !warlock.SiphonLife.Cast(sim, warlock.CurrentTarget) {
		t.Fatal("Siphon Life was not cast")
	}
	if got, want := before-warlock.CurrentMana(), float64(siphonLifeRank.Cost); got != want {
		t.Errorf("Siphon Life cost %v mana, want %v", got, want)
	}
}

// Amplify Curse (18288) has no global cooldown, so the curse can follow at once.
func TestAmplifyCurseIsOffTheGlobalCooldown(t *testing.T) {
	// Amplify Curse is the 9th Affliction talent.
	sim, warlock := newTestWarlock("000000001", proto.WarlockOptions_NoSummon)
	if !warlock.AmplifyCurse.Cast(sim, warlock.CurrentTarget) {
		t.Fatal("Amplify Curse was not cast")
	}
	if !warlock.CurseOfAgony.CanCast(sim, warlock.CurrentTarget) {
		t.Error("Curse of Agony cannot follow Amplify Curse at once")
	}
}

// Shadow Trance (17941) starts with Nightfall's proc, not with the fight, and lasts 10 sec.
func TestShadowTranceDuration(t *testing.T) {
	// Nightfall is the 11th Affliction talent.
	sim, warlock := newTestWarlock("00000000002", proto.WarlockOptions_NoSummon)
	trance := warlock.NightfallProcAura
	if trance.IsActive() {
		t.Error("Shadow Trance is up before a proc")
	}
	trance.Activate(sim)
	if got, want := trance.RemainingDuration(sim), 10*time.Second; got != want {
		t.Errorf("Shadow Trance lasts %s, want %s", got, want)
	}
}

// Every tick makes threat for its damage. Destructive Reach's 10% (17918) covers Immolate's ticks as well.
func TestDotThreat(t *testing.T) {
	// Siphon Life is the 14th Affliction talent, Destructive Reach the 10th Destruction talent.
	_, warlock := newTestWarlock("00000000000001--0000000002", proto.WarlockOptions_NoSummon)
	for name, tc := range map[string]struct {
		spell *core.Spell
		want  float64
	}{
		"Corruption":  {warlock.Corruption, 1},
		"Siphon Life": {warlock.SiphonLife, 1},
		"Immolate":    {warlock.Immolate.RelatedDotSpell, 0.9},
	} {
		if got := tc.spell.ThreatMultiplier; !core.WithinToleranceFloat64(tc.want, got, 0.0001) {
			t.Errorf("%s makes %v threat per damage, want %v", name, got, tc.want)
		}
	}
}

// Improved Drain Soul (18213, 18372) lowers the threat of Affliction spells.
func TestImprovedDrainSoulThreat(t *testing.T) {
	// Improved Drain Soul is the 4th Affliction talent, Siphon Life the 14th, Unstable Affliction the 21st.
	_, warlock := newTestWarlock("000200000000010000001", proto.WarlockOptions_NoSummon)
	for name, tc := range map[string]struct {
		spell *core.Spell
		want  float64
	}{
		"Corruption":          {warlock.Corruption, 0.9},
		"Curse of Agony":      {warlock.CurseOfAgony, 0.9},
		"Siphon Life":         {warlock.SiphonLife, 0.9},
		"Unstable Affliction": {warlock.UnstableAffliction, 0.9},
		"Immolate":            {warlock.Immolate, 1},
	} {
		if got := tc.spell.ThreatMultiplier; !core.WithinToleranceFloat64(tc.want, got, 0.0001) {
			t.Errorf("%s makes %v threat per damage, want %v", name, got, tc.want)
		}
	}
}

func TestCurseOfDoomCostsMana(t *testing.T) {
	sim, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	before := warlock.CurrentMana()
	if !warlock.CurseOfDoom.Cast(sim, warlock.CurrentTarget) {
		t.Fatal("Curse of Doom was not cast")
	}
	if got, want := before-warlock.CurrentMana(), float64(doomRank.Cost); got != want {
		t.Errorf("Curse of Doom cost %v mana, want %v", got, want)
	}
}

func TestConflagrateCooldown(t *testing.T) {
	// Conflagrate is the 18th Destruction talent.
	sim, warlock := newTestWarlock("--000000000000000001", proto.WarlockOptions_NoSummon)
	warlock.Immolate.RelatedDotSpell.Dot(warlock.CurrentTarget).Apply(sim)
	if !warlock.Conflagrate.Cast(sim, warlock.CurrentTarget) {
		t.Fatal("Conflagrate was not cast")
	}
	if got := warlock.Conflagrate.CD.TimeToReady(sim); got != conflagrateRank.Cooldown {
		t.Errorf("Conflagrate is ready in %s, want %s", got, conflagrateRank.Cooldown)
	}
}

// Soul Link (19028) lasts as long as the demon is active, so it needs one.
func TestSoulLinkNeedsADemon(t *testing.T) {
	// Soul Link is the 19th Demonology talent.
	for summon, want := range map[proto.WarlockOptions_Summon]float64{proto.WarlockOptions_NoSummon: 1, proto.WarlockOptions_Imp: 1.05} {
		if _, warlock := newTestWarlock("-0000000000000000001", summon); warlock.PseudoStats.DamageDealtMultiplier != want {
			t.Errorf("damage multiplier %v with %s, want %v", warlock.PseudoStats.DamageDealtMultiplier, summon, want)
		}
	}
}

func TestEmberstormRaisesHellfire(t *testing.T) {
	// Emberstorm is the 16th Destruction talent.
	additive := func(talents string) float64 {
		_, warlock := newTestWarlock(talents, proto.WarlockOptions_NoSummon)
		return warlock.Hellfire.DamageMultiplierAdditive
	}
	if got := additive("--0000000000000005") - additive(""); !core.WithinToleranceFloat64(0.1, got, 0.0001) {
		t.Errorf("Emberstorm raises Hellfire's damage by %v, want 0.1", got)
	}
}

func TestShadowfuryHitsEveryEnemy(t *testing.T) {
	// Shadowfury is the 21st Destruction talent.
	sim, warlock := newTestWarlockAgainst("--000000000000000000001", proto.WarlockOptions_NoSummon,
		core.NewDefaultTarget(), core.NewDefaultTarget(), core.NewDefaultTarget())
	for range 20 { // A cast can miss a target.
		warlock.Shadowfury.SkipCastAndApplyEffects(sim, warlock.CurrentTarget)
	}
	for _, target := range sim.Encounter.ActiveTargetUnits {
		if warlock.Shadowfury.SpellMetrics[target.UnitIndex].TotalDamage == 0 {
			t.Errorf("20 casts of Shadowfury dealt no damage to %s", target.Label)
		}
	}
}

// Seed of Corruption (27243) goes off after 1044 damage, whatever the warlock's spell damage.
func TestSeedOfCorruptionThreshold(t *testing.T) {
	sim, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	seed := warlock.GetSpell(core.ActionID{SpellID: seedRank.SpellID})
	const threshold = 1044
	if warlock.GetStat(stats.SpellDamage) == 0 {
		t.Fatal("the warlock has no spell damage")
	}
	hit := func(damage float64) {
		target.OnSpellHitTaken(sim, warlock.CurseOfDoom, &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: damage})
	}
	seed.Dot(target).Apply(sim)
	if hit(threshold - 1); !seed.Dot(target).IsActive() {
		t.Error("the seed goes off below its threshold")
	}
	if hit(1); seed.Dot(target).IsActive() {
		t.Errorf("the seed stays after %d damage", threshold)
	}

	// A tick of the seed itself counts once.
	seed.Dot(target).Apply(sim)
	before := seed.SpellMetrics[target.UnitIndex].TotalDamage
	seed.Dot(target).TickOnce(sim)
	tick := seed.SpellMetrics[target.UnitIndex].TotalDamage - before
	if hit(threshold - tick - 1); !seed.Dot(target).IsActive() {
		t.Errorf("a tick for %0.0f counts more than once", tick)
	}
	if hit(1); seed.Dot(target).IsActive() {
		t.Errorf("a tick for %0.0f does not count", tick)
	}
}

// Emberstorm's row (17954) names the Fire spells. Shadowburn deals Shadow damage and is not one of them.
func TestEmberstormLeavesShadowburn(t *testing.T) {
	// Shadowburn is the 8th Destruction talent, Emberstorm the 16th.
	additive := func(talents string) float64 {
		_, warlock := newTestWarlock(talents, proto.WarlockOptions_NoSummon)
		return warlock.Shadowburn.DamageMultiplierAdditive
	}
	if with, without := additive("--0000000100000005"), additive("--00000001"); with != without {
		t.Errorf("Emberstorm changes Shadowburn's damage from %v to %v", without, with)
	}
}

// Suppression (18174 to 18178) gives 2% hit per point to every Affliction spell.
func TestSuppressionHit(t *testing.T) {
	// Suppression is the 1st Affliction talent, Siphon Life the 14th, Unstable Affliction the 21st.
	_, without := newTestWarlock("000000000000010000001", proto.WarlockOptions_NoSummon)
	_, with := newTestWarlock("500000000000010000001", proto.WarlockOptions_NoSummon)
	for spellID, want := range map[core.ActionID]float64{
		{SpellID: corruptionRank.SpellID}:   10,
		{SpellID: siphonLifeRank.SpellID}:   10,
		{SpellID: uaRank.SpellID}:           10,
		{SpellID: seedRank.SpellID, Tag: 2}: 10, // The explosion.
		{SpellID: immolateRank.SpellID}:     0,
	} {
		if got := with.GetSpell(spellID).BonusHitPercent - without.GetSpell(spellID).BonusHitPercent; got != want {
			t.Errorf("%s gains %v%% hit from 5 points, want %v%%", spellID, got, want)
		}
	}
}

// The seed counts the damage its target takes, of any school and from anyone.
func TestSeedOfCorruptionCountsEverySchool(t *testing.T) {
	sim, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	target := warlock.CurrentTarget
	dot := warlock.GetSpell(core.ActionID{SpellID: seedRank.SpellID}).Dot(target)
	result := &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: 10000}
	dot.Apply(sim)
	if target.OnSpellHitTaken(sim, warlock.Immolate, result); dot.IsActive() {
		t.Error("a Fire hit for 10000 does not set the seed off")
	}
	dot.Apply(sim)
	if target.OnPeriodicDamageTaken(sim, warlock.Immolate.RelatedDotSpell, result); dot.IsActive() {
		t.Error("a Fire tick for 10000 does not set the seed off")
	}
}

// Hellfire's hits on enemies (27214) gain 14.3% of spell damage. The 9.5% of the channel's row (27213) is for the warlock's own burn.
func TestHellfireCoefficient(t *testing.T) {
	_, warlock := newTestWarlock("", proto.WarlockOptions_NoSummon)
	if got := warlock.Hellfire.AOEDot().BonusCoefficient; !core.WithinToleranceFloat64(0.143, got, 0.0001) {
		t.Errorf("a tick of Hellfire gains %v of spell damage, want 0.143", got)
	}
}

// Hellfire burns the warlock (27213) for its own 9.5% of spell damage, raised by Emberstorm as the damage to enemies is.
func TestHellfireBurn(t *testing.T) {
	// Emberstorm is the 16th Destruction talent.
	for talents, multiplier := range map[string]float64{"": 1, "--0000000000000005": 1.1} {
		sim, warlock := newTestWarlock(talents, proto.WarlockOptions_NoSummon)
		dot := warlock.Hellfire.AOEDot()
		dot.Apply(sim)
		before := warlock.CurrentHealth()
		dot.TickOnce(sim)
		spellPower := warlock.GetStat(stats.SpellDamage) + warlock.GetStat(stats.FireDamage)
		// The row rolls 307 to 308.
		if got, want := before-warlock.CurrentHealth(), (307.5+0.095*spellPower)*multiplier; !core.WithinToleranceFloat64(want, got, 0.6) {
			t.Errorf("talents %q: a tick burns the warlock for %0.1f, want %0.1f", talents, got, want)
		}
	}
}
