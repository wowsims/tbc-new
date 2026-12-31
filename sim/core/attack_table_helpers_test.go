package core

import (
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func newVersusTestUnit() (*Unit, *AttackTable, *AttackTable) {
	unit := &Unit{Type: PlayerUnit, Level: 70, auraTracker: newAuraTracker()}
	undead := &Unit{Type: EnemyUnit, Level: 73, MobType: proto.MobType_MobTypeUndead}
	humanoid := &Unit{Type: EnemyUnit, Level: 73, MobType: proto.MobType_MobTypeHumanoid}
	unit.AttackTables = []*AttackTable{NewAttackTable(unit, undead), NewAttackTable(unit, humanoid)}
	return unit, unit.AttackTables[0], unit.AttackTables[1]
}

func TestAddMobTypeBonusStatsAddsAgainstTheNamedTypes(t *testing.T) {
	unit, undead, humanoid := newVersusTestUnit()
	bonus := stats.Stats{stats.AttackPower: 150}

	unit.AddMobTypeBonusStats(ActionID{SpellID: 1}, bonus, proto.MobType_MobTypeUndead, proto.MobType_MobTypeDemon)
	if got := undead.VersusStats[stats.AttackPower]; got != 150 {
		t.Errorf("Undead attack power %v, want 150", got)
	}
	if got := humanoid.VersusStats[stats.AttackPower]; got != 0 {
		t.Errorf("Humanoid attack power %v, want 0", got)
	}

	unit.AddMobTypeBonusStats(ActionID{SpellID: 1}, bonus.Invert(), proto.MobType_MobTypeUndead)
	if got := undead.VersusStats[stats.AttackPower]; got != 0 {
		t.Errorf("Undead attack power %v after the negative bonus, want 0", got)
	}
}

func TestMultiplyDamageVersusMultipliesOnlyTheNamedTypes(t *testing.T) {
	unit, undead, humanoid := newVersusTestUnit()

	unit.MultiplyDamageVersus(ActionID{SpellID: 1}, 1.05, proto.MobType_MobTypeUndead)
	unit.MultiplyCritDamageVersus(ActionID{SpellID: 1}, 1.05, proto.MobType_MobTypeUndead)
	unit.MultiplyDamageVersus(ActionID{SpellID: 1}, 1.02, proto.MobType_MobTypeDemon, proto.MobType_MobTypeUndead)
	want := 1.0
	want *= 1.05
	want *= 1.02
	if undead.DamageDealtMultiplier != want || undead.CritMultiplier != 1.05 {
		t.Errorf("Undead damage %v and crit %v, want %v and 1.05", undead.DamageDealtMultiplier, undead.CritMultiplier, want)
	}
	if humanoid.DamageDealtMultiplier != 1 || humanoid.CritMultiplier != 1 {
		t.Errorf("Humanoid damage %v and crit %v, want 1 and 1", humanoid.DamageDealtMultiplier, humanoid.CritMultiplier)
	}
}

// A mob type the list names twice counts once, as the attack tables count it.
func TestAMobTypeNamedTwiceCountsOnce(t *testing.T) {
	unit, undead, _ := newVersusTestUnit()
	undeadType := proto.MobType_MobTypeUndead

	unit.MultiplyDamageVersus(ActionID{SpellID: 1}, 1.1, undeadType, undeadType)
	if bonuses := unit.mobTypeBonusesProto(); len(bonuses) != 1 || bonuses[0].DamageMultiplier != undead.DamageDealtMultiplier {
		t.Errorf("the sheet lists %v, want the table's x%v against Undead once", bonuses, undead.DamageDealtMultiplier)
	}
}

func TestAddArmorIgnoreFactorAddsToEveryTable(t *testing.T) {
	unit, undead, humanoid := newVersusTestUnit()

	unit.AddArmorIgnoreFactor(0.15)
	unit.AddArmorIgnoreFactor(-0.05)
	for _, at := range []*AttackTable{undead, humanoid} {
		if !WithinToleranceFloat64(0.10, at.ArmorIgnoreFactor, 1e-12) {
			t.Errorf("armor ignored %v, want 0.10", at.ArmorIgnoreFactor)
		}
	}
}

func TestAttachMobTypeBonusStatsFollowsTheAura(t *testing.T) {
	unit, undead, _ := newVersusTestUnit()
	aura := unit.RegisterAura(Aura{Label: "Versus", Duration: NeverExpires}).
		AttachMobTypeBonusStats(ActionID{SpellID: 1}, stats.Stats{stats.SpellDamage: 58}, proto.MobType_MobTypeUndead)

	aura.OnGain(aura, nil)
	if got := undead.VersusStats[stats.SpellDamage]; got != 58 {
		t.Errorf("spell damage against Undead %v while up, want 58", got)
	}
	aura.OnExpire(aura, nil)
	if got := undead.VersusStats[stats.SpellDamage]; got != 0 {
		t.Errorf("spell damage against Undead %v after expiry, want 0", got)
	}
}

// The helpers change nothing before the attack tables exist: the build phases measure the stats
// before the environment is finalized, and the auras that add versus stats run then too.
func TestVersusHelpersWaitForTheAttackTables(t *testing.T) {
	unit := &Unit{Type: PlayerUnit, Level: 70, auraTracker: newAuraTracker()}
	unit.AddMobTypeBonusStats(ActionID{SpellID: 1}, stats.Stats{stats.AttackPower: 10}, proto.MobType_MobTypeUndead)
	unit.MultiplyDamageVersus(ActionID{SpellID: 1}, 1.1, proto.MobType_MobTypeUndead)
	if len(unit.mobTypeBonuses) != 0 || len(unit.versusSources) != 0 {
		t.Errorf("a unit with no attack tables keeps bonuses %v and sources %v, want none", unit.mobTypeBonuses, unit.versusSources)
	}
}

type versusLogTest struct {
	sim    *Simulation
	unit   *Character
	target *Unit
	strike *Spell
	logs   []string
}

func newVersusLogTest() *versusLogTest {
	sim := SetupFakeRageSim()
	return versusLogTestOn(sim, &sim.Raid.Parties[0].Players[0].(*FakeRageWarrior).Character)
}

func versusLogTestOn(sim *Simulation, unit *Character) *versusLogTest {
	vt := &versusLogTest{
		sim:    sim,
		unit:   unit,
		target: sim.Encounter.ActiveTargetUnits[0],
	}
	vt.strike = versusTestSpell(vt.unit, 100, SpellSchoolPhysical, nil)
	sim.Log = func(message string, vals ...any) { vt.logs = append(vt.logs, fmt.Sprintf(message, vals...)) }
	return vt
}

// Deals 100 damage. The strike adds attack power to it, as a weapon strike does.
func (vt *versusLogTest) deal(spell *Spell, outcome HitOutcome) {
	baseDamage := 100.0
	if spell == vt.strike {
		baseDamage += spell.MeleeAttackPower(vt.target) / 14
	}
	result := spell.CalcDamage(vt.sim, vt.target, baseDamage, func(_ *Simulation, result *SpellResult, _ *AttackTable) { result.Outcome = outcome })
	spell.DealDamage(vt.sim, result)
}

func (vt *versusLogTest) tick(spell *Spell, outcome HitOutcome) {
	result := spell.CalcPeriodicDamage(vt.sim, vt.target, 100, func(_ *Simulation, result *SpellResult, _ *AttackTable) { result.Outcome = outcome })
	spell.DealPeriodicDamage(vt.sim, result)
}

func (vt *versusLogTest) damageLine(t *testing.T, spell *Spell, outcome HitOutcome) string {
	t.Helper()
	return vt.lineOf(t, func() { vt.deal(spell, outcome) })
}

func (vt *versusLogTest) lineOf(t *testing.T, hit func()) string {
	t.Helper()
	lines := vt.linesOf(hit)
	if len(lines) == 0 {
		t.Fatalf("no damage line among %q", vt.logs)
	}
	return lines[0]
}

// The damage lines a hit logs, in order.
func (vt *versusLogTest) linesOf(hit func()) []string {
	vt.logs = nil
	hit()
	var lines []string
	for _, line := range vt.logs {
		if strings.Contains(line, "(Threat: ") {
			lines = append(lines, line)
		}
	}
	return lines
}

func TestDamageLogNamesTheVersusSourcesTheHitTook(t *testing.T) {
	vt := newVersusLogTest()
	humanoid, undead := proto.MobType_MobTypeHumanoid, proto.MobType_MobTypeUndead
	if vt.target.MobType != humanoid {
		t.Fatalf("the target is %v, want Humanoid", vt.target.MobType)
	}
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 11}, 1.05, humanoid)
	vt.unit.MultiplyCritDamageVersus(ActionID{SpellID: 33}, 1.1, humanoid)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81, stats.SpellDamage: 40}, humanoid, undead)
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 44}, 2, undead)

	for _, c := range []struct {
		outcome HitOutcome
		want    string
	}{
		{OutcomeHit, "Humanoid: {ItemID: 11} x1.05; {SpellID: 22} +81 AttackPower]"},
		{OutcomeCrit, "Humanoid: {ItemID: 11} x1.05; {SpellID: 33} x1.1 crit; {SpellID: 22} +81 AttackPower]"},
	} {
		if line := vt.damageLine(t, vt.strike, c.outcome); versusTag(line) != c.want {
			t.Errorf("%v line %q, want the tag %q", c.outcome, line, c.want)
		}
	}
	if line := vt.damageLine(t, vt.strike, OutcomeMiss); versusTag(line) != "" {
		t.Errorf("a miss is tagged: %q", line)
	}
}

func TestDamageLogTagsNoSourceOfAnotherMobType(t *testing.T) {
	vt := newVersusLogTest()
	undead := proto.MobType_MobTypeUndead
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 11}, 1.05, undead)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, undead)

	if line := vt.damageLine(t, vt.strike, OutcomeHit); versusTag(line) != "" {
		t.Errorf("a hit on a Humanoid is tagged with bonuses against Undead: %q", line)
	}
}

func TestDamageLogDropsASourceTakenBackOff(t *testing.T) {
	var aura *Aura
	sim, fw, _ := setupFakeRageRotationWith(func(character *Character) {
		aura = character.RegisterAura(Aura{Label: "Test Humanoid Bane", Duration: NeverExpires}).
			AttachMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, proto.MobType_MobTypeHumanoid)
	})
	vt := versusLogTestOn(sim, &fw.Character)
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 11}, 1.05, vt.target.MobType)
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 11}, 1/1.05, vt.target.MobType)

	aura.Activate(sim)
	if line, want := vt.damageLine(t, vt.strike, OutcomeHit), "Humanoid: {SpellID: 22} +81 AttackPower]"; versusTag(line) != want {
		t.Errorf("line %q while the aura is up, want the tag %q", line, want)
	}
	aura.Deactivate(sim)
	if line := vt.damageLine(t, vt.strike, OutcomeHit); versusTag(line) != "" {
		t.Errorf("line %q after the aura fell off, want no tag", line)
	}
}

func TestDamageLogTagsATickByTheDotsBonusCoefficient(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	vt := versusLogTestOn(sim, &fa.Character)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81, stats.SpellDamage: 40}, vt.target.MobType)

	line := vt.lineOf(t, func() { vt.tick(fa.Spell, OutcomeHit) })
	if want := "Demon: {SpellID: 22} +40 SpellDamage]"; !strings.Contains(line, " tick ") || versusTag(line) != want {
		t.Errorf("tick line %q, want a tick with the tag %q", line, want)
	}
}

func TestDamageLogNamesTheSpellsOwnVersusBonus(t *testing.T) {
	vt := newVersusLogTest()
	bolt := vt.unit.RegisterSpell(SpellConfig{
		SpellID:          101,
		SpellSchool:      SpellSchoolFire,
		ProcMask:         ProcMaskSpellDamage,
		DefenseType:      DefenseTypeMagic,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		BonusCoefficient: 1,
		VersusBonus:      &VersusBonus{Multiplier: 3, MobTypes: []proto.MobType{proto.MobType_MobTypeHumanoid}},
	})
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81, stats.SpellDamage: 40}, vt.target.MobType)

	if line, want := vt.damageLine(t, bolt, OutcomeHit), "Humanoid: {SpellID: 101} x3 base; {SpellID: 22} +40 SpellDamage]"; versusTag(line) != want {
		t.Errorf("line %q, want the tag %q", line, want)
	}
}

// The spell's own VersusBonus scales the base alone: the 40 spell damage against Humanoids joins after it.
func TestASpellsVersusBonusScalesItsBaseDamage(t *testing.T) {
	vt := newVersusLogTest()
	bolt := func(id int32, bonus *VersusBonus) *Spell {
		return vt.unit.RegisterSpell(SpellConfig{
			SpellID:          id,
			SpellSchool:      SpellSchoolFire,
			ProcMask:         ProcMaskSpellDamage,
			DefenseType:      DefenseTypeMagic,
			Flags:            SpellFlagIgnoreModifiers | SpellFlagIgnoreResists,
			DamageMultiplier: 1,
			ThreatMultiplier: 1,
			BonusCoefficient: 1,
			VersusBonus:      bonus,
		})
	}
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.SpellDamage: 40}, vt.target.MobType)
	plain := bolt(101, nil)
	tripled := bolt(102, &VersusBonus{Multiplier: 3, MobTypes: []proto.MobType{proto.MobType_MobTypeHumanoid}})
	elsewhere := bolt(103, &VersusBonus{Multiplier: 3, MobTypes: []proto.MobType{proto.MobType_MobTypeUndead}})

	hit := func(spell *Spell) float64 {
		return spell.CalcDamage(vt.sim, vt.target, 100, spell.OutcomeAlwaysHitNoHitCounter).Damage
	}
	base := hit(plain)
	if got := hit(tripled); !WithinToleranceFloat64(base+200, got, 1e-9) {
		t.Errorf("a x3 bonus against the target deals %v, want %v", got, base+200)
	}
	if got := hit(elsewhere); got != base {
		t.Errorf("a x3 bonus against another mob type deals %v, want %v", got, base)
	}
}

// The tag body of a damage line, the text after " [Versus ", or "" when the line carries none.
func versusTag(line string) string {
	_, tag, _ := strings.Cut(line, " [Versus ")
	return tag
}

// A spell of the school on the melee table whose effects deal the damage baseDamage returns.
func versusTestHit(unit *Character, id int32, school SpellSchool, baseDamage func(*Spell, *Unit) float64) *Spell {
	return versusTestSpell(unit, id, school, func(sim *Simulation, target *Unit, spell *Spell) {
		spell.CalcAndDealDamage(sim, target, baseDamage(spell, target), spell.OutcomeAlwaysHitNoHitCounter)
	})
}

// A spell of the school on the melee table that runs apply.
func versusTestSpell(unit *Character, id int32, school SpellSchool, apply func(*Simulation, *Unit, *Spell)) *Spell {
	return unit.RegisterSpell(SpellConfig{
		SpellID:          id,
		SpellSchool:      school,
		ProcMask:         ProcMaskMeleeMHSpecial,
		DefenseType:      DefenseTypeMelee,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		ApplyEffects:     apply,
	})
}

func flatDamage(*Spell, *Unit) float64 { return 100 }

func attackPowerDamage(spell *Spell, target *Unit) float64 {
	return 100 + spell.MeleeAttackPower(target)/14
}

func TestDamageLogListsTheStatsTheDamageRead(t *testing.T) {
	vt := newVersusLogTest()
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81, stats.RangedAttackPower: 70, stats.SpellDamage: 40, stats.PhysicalDamage: 6}, vt.target.MobType)

	for i, c := range []struct {
		name       string
		school     SpellSchool
		baseDamage func(*Spell, *Unit) float64
		want       string
	}{
		{"a melee hit of flat holy damage", SpellSchoolHoly, flatDamage, ""},
		{"a flat physical strike, which takes the flat physical bonus", SpellSchoolPhysical, flatDamage, "Humanoid: {SpellID: 22} +6 PhysicalDamage]"},
		{"a holy hit on attack power", SpellSchoolHoly, attackPowerDamage, "Humanoid: {SpellID: 22} +81 AttackPower]"},
		{"a holy hit on ranged attack power", SpellSchoolHoly, func(spell *Spell, target *Unit) float64 {
			return 100 + spell.RangedAttackPower(target)/14
		}, "Humanoid: {SpellID: 22} +70 RangedAttackPower]"},
		{"a holy hit on attack power that adds spell damage by hand", SpellSchoolHoly, func(spell *Spell, target *Unit) float64 {
			return attackPowerDamage(spell, target) + spell.VersusStat(target, stats.SpellDamage)
		}, "Humanoid: {SpellID: 22} +40 SpellDamage; {SpellID: 22} +81 AttackPower]"},
	} {
		spell := versusTestHit(vt.unit, int32(101+i), c.school, c.baseDamage)
		line := vt.lineOf(t, func() { spell.SkipCastAndApplyEffects(vt.sim, vt.target) })
		if versusTag(line) != c.want {
			t.Errorf("%s: line %q, want the tag %q", c.name, line, c.want)
		}
	}
}

// Melee attack power reads the melee bonus against the mob type, and ranged attack power the ranged one.
func TestAttackPowerReadsItsOwnVersusStat(t *testing.T) {
	vt := newVersusLogTest()
	meleeBefore, rangedBefore := vt.strike.MeleeAttackPower(vt.target), vt.strike.RangedAttackPower(vt.target)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81, stats.RangedAttackPower: 70}, vt.target.MobType)

	if got := vt.strike.MeleeAttackPower(vt.target) - meleeBefore; got != 81 {
		t.Errorf("melee attack power gains %v against the target, want 81", got)
	}
	if got := vt.strike.RangedAttackPower(vt.target) - rangedBefore; got != 70 {
		t.Errorf("ranged attack power gains %v against the target, want 70", got)
	}
}

func TestDamageLogTagsATickByWhatTheTickRead(t *testing.T) {
	const hitTag = "Humanoid: {SpellID: 22} +70 RangedAttackPower]"
	rangedTick := func(sim *Simulation, target *Unit, dot *Dot) {
		dot.Spell.CalcAndDealPeriodicDamage(sim, target, 100+dot.Spell.RangedAttackPower(target)/14, dot.OutcomeTick)
	}
	flatTick := func(sim *Simulation, target *Unit, dot *Dot) {
		dot.Spell.CalcAndDealPeriodicDamage(sim, target, 100, dot.OutcomeTick)
	}
	// An area dot lives on its caster and ticks every enemy.
	flatAreaTick := func(sim *Simulation, _ *Unit, dot *Dot) {
		dot.Spell.CalcAndDealPeriodicAoeDamage(sim, 100, dot.OutcomeTick)
	}
	cases := []struct {
		name   string
		isAOE  bool
		onTick OnTick
		tick   string
		spell  *Spell
	}{
		{name: "a dot whose ticks read ranged attack power", onTick: rangedTick, tick: hitTag},
		{name: "a dot of flat ticks", onTick: flatTick, tick: ""},
		{name: "an area dot of flat ticks", isAOE: true, onTick: flatAreaTick, tick: ""},
	}
	sim, fw, _ := setupFakeRageRotationWith(func(character *Character) {
		for i := range cases {
			id := int32(101 + i)
			cases[i].spell = character.RegisterSpell(SpellConfig{
				SpellID:          id,
				SpellSchool:      SpellSchoolFire,
				ProcMask:         ProcMaskSpellDamage,
				DefenseType:      DefenseTypeMagic,
				DamageMultiplier: 1,
				ThreatMultiplier: 1,
				ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
					spell.CalcAndDealDamage(sim, target, 100+spell.RangedAttackPower(target)/14, spell.OutcomeAlwaysHitNoHitCounter)
				},
				Dot: DotConfig{
					Aura:          Aura{Label: fmt.Sprintf("Test Trap %d", id)},
					IsAOE:         cases[i].isAOE,
					NumberOfTicks: 1,
					TickLength:    time.Second,
					OnTick:        cases[i].onTick,
				},
			})
		}
	})
	for _, c := range cases {
		c.spell.finalize()
	}
	vt := versusLogTestOn(sim, &fw.Character)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.RangedAttackPower: 70, stats.SpellDamage: 40}, vt.target.MobType)

	for _, c := range cases {
		if line := vt.lineOf(t, func() { c.spell.SkipCastAndApplyEffects(sim, vt.target) }); versusTag(line) != hitTag {
			t.Errorf("%s: hit line %q, want the tag %q", c.name, line, hitTag)
		}
		dot := c.spell.AOEDot()
		if !c.isAOE {
			dot = c.spell.Dot(vt.target)
		}
		line := vt.lineOf(t, func() { dot.TickOnce(sim) })
		if !strings.Contains(line, " tick ") || versusTag(line) != c.tick {
			t.Errorf("%s: tick line %q, want a tick with the tag %q", c.name, line, c.tick)
		}
	}
}

// A read no hit dealt, of damage only expected or before the cast, leaves no stat on a later hit.
func TestDamageLogNamesNoStatALeftoverReadTook(t *testing.T) {
	vt := newVersusLogTest()
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, vt.target.MobType)
	expected := vt.unit.RegisterSpell(SpellConfig{
		SpellID:          101,
		SpellSchool:      SpellSchoolHoly,
		ProcMask:         ProcMaskMeleeMHSpecial,
		DefenseType:      DefenseTypeMelee,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		ExpectedInitialDamage: func(sim *Simulation, target *Unit, spell *Spell, _ bool) *SpellResult {
			return spell.CalcDamage(sim, target, attackPowerDamage(spell, target), spell.OutcomeAlwaysHitNoHitCounter)
		},
	})
	cast := versusTestHit(vt.unit, 103, SpellSchoolHoly, flatDamage)

	for _, c := range []struct {
		name string
		hit  func()
	}{
		{"a hit after its expected damage read attack power", func() {
			expected.ExpectedInitialDamage(vt.sim, vt.target)
			vt.deal(expected, OutcomeHit)
		}},
		{"a cast after attack power was read outside it", func() {
			cast.MeleeAttackPower(vt.target)
			cast.SkipCastAndApplyEffects(vt.sim, vt.target)
		}},
	} {
		if line := vt.lineOf(t, c.hit); versusTag(line) != "" {
			t.Errorf("%s: line %q, want no tag", c.name, line)
		}
	}
}

const attackPowerTag = "Humanoid: {SpellID: 22} +81 AttackPower]"

// Two hits one cast computes: the first reads attack power, the second deals flat damage.
func TestDamageLogNamesOnlyWhatEachHitRead(t *testing.T) {
	vt := newVersusLogTest()
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, vt.target.MobType)
	spell := versusTestSpell(vt.unit, 101, SpellSchoolHoly, func(sim *Simulation, target *Unit, spell *Spell) {
		read := spell.CalcDamage(sim, target, attackPowerDamage(spell, target), spell.OutcomeAlwaysHitNoHitCounter)
		flat := spell.CalcDamage(sim, target, 100, spell.OutcomeAlwaysHitNoHitCounter)
		spell.DealDamage(sim, read)
		spell.DealDamage(sim, flat)
	})

	lines := vt.linesOf(func() { spell.SkipCastAndApplyEffects(vt.sim, vt.target) })
	if len(lines) != 2 || versusTag(lines[0]) != attackPowerTag || versusTag(lines[1]) != "" {
		t.Errorf("lines %q, want the first tagged %q and the second untagged", lines, attackPowerTag)
	}
}

// A cleave or an area hit reads attack power once for all its targets, and a batched hit deals its
// damage after computing every target's.
func TestDamageLogNamesAReadOnEveryResultItWentInto(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2})
	sim := setupFakeRageSimFrom(request)
	vt := versusLogTestOn(sim, &sim.Raid.Parties[0].Players[0].(*FakeRageWarrior).Character)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, vt.target.MobType)

	for i, c := range []struct {
		name string
		deal func(sim *Simulation, target *Unit, spell *Spell, baseDamage float64)
	}{
		{"a cleave dealt last target first", func(sim *Simulation, target *Unit, spell *Spell, baseDamage float64) {
			results := spell.CalcCleaveDamage(sim, target, 2, baseDamage, spell.OutcomeAlwaysHitNoHitCounter)
			for _, result := range slices.Backward(results) {
				spell.DealDamage(sim, result)
			}
		}},
		{"a batched area hit", func(sim *Simulation, _ *Unit, spell *Spell, baseDamage float64) {
			spell.CalcAoeDamage(sim, baseDamage, spell.OutcomeAlwaysHitNoHitCounter)
			spell.DealBatchedAoeDamage(sim)
		}},
		{"an area hit dealt target by target", func(sim *Simulation, _ *Unit, spell *Spell, baseDamage float64) {
			spell.CalcAndDealAoeDamage(sim, baseDamage, spell.OutcomeAlwaysHitNoHitCounter)
		}},
	} {
		spell := versusTestSpell(vt.unit, int32(101+i), SpellSchoolHoly, func(sim *Simulation, target *Unit, spell *Spell) {
			c.deal(sim, target, spell, attackPowerDamage(spell, target))
		})
		lines := vt.linesOf(func() { spell.SkipCastAndApplyEffects(sim, vt.target) })
		if len(lines) != 2 || versusTag(lines[0]) != attackPowerTag || versusTag(lines[1]) != attackPowerTag {
			t.Errorf("%s: lines %q, want two, each tagged %q", c.name, lines, attackPowerTag)
		}
	}
}

// A cleave or an area hit that declares the attack power its base damage read gives each target its own
// versus share of it, from either end: a Beast takes none of the Humanoid's, and a Humanoid gains its own
// when the base damage was read on the Beast.
func TestAreaHitsReadingAStatTakeEachTargetsOwnVersusShare(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeBeast, SwingSpeed: 2})
	sim := setupFakeRageSimFrom(request)
	vt := versusLogTestOn(sim, &sim.Raid.Parties[0].Players[0].(*FakeRageWarrior).Character)
	humanoid, beast := vt.target, sim.Encounter.ActiveTargetUnits[1]
	read := StatRead{Stat: stats.AttackPower, PerPoint: 1.0 / 14}

	for i, c := range []struct {
		name string
		calc func(sim *Simulation, target *Unit, spell *Spell, baseDamage float64) SpellResultSlice
	}{
		{"a cleave", func(sim *Simulation, target *Unit, spell *Spell, baseDamage float64) SpellResultSlice {
			return spell.CalcCleaveDamageReading(sim, target, 2, baseDamage, read, spell.OutcomeAlwaysHitNoHitCounter)
		}},
		{"an area hit", func(sim *Simulation, target *Unit, spell *Spell, baseDamage float64) SpellResultSlice {
			return spell.CalcAoeDamageReading(sim, target, baseDamage, read, spell.OutcomeAlwaysHitNoHitCounter)
		}},
	} {
		damage := map[*Unit]float64{}
		spell := versusTestSpell(vt.unit, int32(101+i), SpellSchoolHoly, func(sim *Simulation, target *Unit, spell *Spell) {
			for _, result := range c.calc(sim, target, spell, attackPowerDamage(spell, target)) {
				damage[result.Target] = result.Damage
			}
			spell.DealBatchedAoeDamage(sim)
		})
		// No partial resist: the damage moves only with the attack power.
		spell.Flags |= SpellFlagIgnoreResists
		castOn := func(target *Unit) map[*Unit]string {
			tags := map[*Unit]string{}
			lines := vt.linesOf(func() { spell.SkipCastAndApplyEffects(sim, target) })
			for _, line := range lines {
				if strings.Contains(line, beast.LogLabel()) {
					tags[beast] = versusTag(line)
				} else {
					tags[humanoid] = versusTag(line)
				}
			}
			if len(lines) != 2 {
				t.Fatalf("%s on %s: lines %q, want two", c.name, target.Label, lines)
			}
			return tags
		}

		castOn(humanoid)
		without := maps.Clone(damage)
		vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, humanoid.MobType)
		readOnHumanoid := 0.0
		for _, first := range []*Unit{humanoid, beast} {
			tags := castOn(first)
			if tags[humanoid] != attackPowerTag || tags[beast] != "" {
				t.Errorf("%s read on the %s: Humanoid tag %q and Beast tag %q, want %q and none", c.name, first.MobType, tags[humanoid], tags[beast], attackPowerTag)
			}
			if math.Abs(damage[beast]-without[beast]) > 1e-9 || damage[humanoid] <= without[humanoid] {
				t.Errorf("%s read on the %s: Humanoid %v and Beast %v, want the Humanoid above %v and the Beast at %v", c.name, first.MobType, damage[humanoid], damage[beast], without[humanoid], without[beast])
			}
			if first == humanoid {
				readOnHumanoid = damage[humanoid]
			} else if math.Abs(damage[humanoid]-readOnHumanoid) > 1e-9 {
				t.Errorf("%s read on the Beast: the Humanoid took %v, want the %v it takes read on itself", c.name, damage[humanoid], readOnHumanoid)
			}
		}
		vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: -81}, humanoid.MobType)
	}
}

func TestDamageLogNamesAnItemsStatsByTheItem(t *testing.T) {
	vt := newVersusLogTest()
	item := &Item{ID: 12345, ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {MobTypeStats: []*proto.MobTypeStats{
		{MobTypes: []proto.MobType{vt.target.MobType}, Stats: map[int32]float64{int32(stats.AttackPower): 81}},
	}}}}
	vt.unit.addItemMobTypeStats(item, 1)

	if line, want := vt.damageLine(t, vt.strike, OutcomeHit), "Humanoid: {ItemID: 12345} +81 AttackPower]"; versusTag(line) != want {
		t.Errorf("line %q, want the tag %q", line, want)
	}
	vt.unit.addItemMobTypeStats(item, -1)
	if line := vt.damageLine(t, vt.strike, OutcomeHit); versusTag(line) != "" {
		t.Errorf("line %q with the item taken off, want no tag", line)
	}
}

func TestDamageLogNamesTheProcThatCastTheSpell(t *testing.T) {
	humanoids := []proto.MobType{proto.MobType_MobTypeHumanoid}
	undead := []proto.MobType{proto.MobType_MobTypeUndead}
	for _, c := range []struct {
		name     string
		mult     float64
		mobTypes []proto.MobType
		want     string
	}{
		{"a likelier proc on a Humanoid", 3, humanoids, "Humanoid: {ItemID: 11815} x3 proc chance]"},
		{"a proc on Humanoids alone on a Humanoid", 0, humanoids, "Humanoid: {ItemID: 11815} proc only]"},
		{"a likelier proc on another mob type", 3, undead, ""},
	} {
		vt := newVersusLogTest()
		vt.strike.VersusProc = &VersusProc{Source: ActionID{ItemID: 11815}, Multiplier: c.mult, MobTypes: c.mobTypes}

		if line := vt.damageLine(t, vt.strike, OutcomeHit); versusTag(line) != c.want {
			t.Errorf("%s: line %q, want the tag %q", c.name, line, c.want)
		}
	}
}

// A spell flagged to take no damage versus creature types skips their multipliers and names none.
func TestNoDamageVersusSkipsTheMobTypeMultiplier(t *testing.T) {
	vt := newVersusLogTest()
	vt.unit.MultiplyDamageVersus(ActionID{SpellID: 20557}, 1.05, vt.target.MobType)
	table := vt.unit.AttackTables[vt.target.UnitIndex]
	totem := versusTestSpell(vt.unit, 101, SpellSchoolFire, nil)

	with := totem.attackerDamageMultiplierInternal(table)
	totem.Flags |= SpellFlagNoDamageVersus
	if without := totem.attackerDamageMultiplierInternal(table); !WithinToleranceFloat64(with/1.05, without, 1e-12) {
		t.Errorf("the flagged spell multiplies by %v, want %v", without, with/1.05)
	}
	if line := vt.damageLine(t, totem, OutcomeHit); versusTag(line) != "" {
		t.Errorf("the flagged spell's line %q, want no tag", line)
	}
}

func TestDamageWithoutALogBuildsNoTag(t *testing.T) {
	vt := newVersusLogTest()
	vt.sim.Log = nil
	hit := func() { vt.deal(vt.strike, OutcomeHit) }
	without := testing.AllocsPerRun(100, hit)
	humanoids := VersusBonus{Multiplier: 2, MobTypes: []proto.MobType{vt.target.MobType}}
	vt.unit.MultiplyDamageVersus(ActionID{ItemID: 11}, 1.05, vt.target.MobType)
	vt.unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, vt.target.MobType)
	vt.strike.VersusProc = &VersusProc{Source: ActionID{ItemID: 11815}, VersusBonus: humanoids}

	if with := testing.AllocsPerRun(100, hit); with != without {
		t.Errorf("a hit with no log allocates %v times under versus bonuses, %v without", with, without)
	}
}

// A cleave that reads attack power gives each target its own versus share with no allocation of its own:
// the per-target step holds the share read on the first target, and it stays off the heap only while
// the compiler inlines it into the iteration.
func TestCleaveReadingAStatAllocatesNoMoreThanAPlainCleave(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeBeast, SwingSpeed: 2})
	sim := setupFakeRageSimFrom(request)
	sim.Log = nil
	unit := &sim.Raid.Parties[0].Players[0].(*FakeRageWarrior).Character
	first := sim.Encounter.ActiveTargetUnits[0]
	unit.AddMobTypeBonusStats(ActionID{SpellID: 22}, stats.Stats{stats.AttackPower: 81}, first.MobType)
	spell := versusTestSpell(unit, 101, SpellSchoolPhysical, nil)
	read := StatRead{Stat: stats.AttackPower, PerPoint: 1.0 / 14}

	plain := testing.AllocsPerRun(100, func() {
		spell.CalcCleaveDamage(sim, first, 2, attackPowerDamage(spell, first), spell.OutcomeAlwaysHitNoHitCounter)
	})
	reading := testing.AllocsPerRun(100, func() {
		spell.CalcCleaveDamageReading(sim, first, 2, attackPowerDamage(spell, first), read, spell.OutcomeAlwaysHitNoHitCounter)
	})
	if reading != plain {
		t.Errorf("a cleave reading attack power allocates %v times a hit, a plain cleave %v", reading, plain)
	}
}

// A channel's start that lands for no damage is marked as the channel start. A miss, a channel's hit that deals
// damage, a hit an absorb takes whole and a zero-damage hit of a spell that is no channel keep their usual line.
func TestDamageLogMarksAChannelsStart(t *testing.T) {
	vt := newVersusLogTest()
	channel := vt.unit.RegisterSpell(SpellConfig{
		SpellID:          102,
		SpellSchool:      SpellSchoolArcane,
		ProcMask:         ProcMaskSpellDamage,
		Flags:            SpellFlagChanneled,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
	})
	// absorbed is the damage the hit rolled before an absorb took it.
	outcomeOnly := func(spell *Spell, outcome HitOutcome, absorbed float64) func() {
		return func() {
			result := spell.CalcOutcome(vt.sim, vt.target, func(_ *Simulation, result *SpellResult, _ *AttackTable) {
				result.Outcome = outcome
				result.PostOutcomeDamage = absorbed
			})
			spell.DealOutcome(vt.sim, result)
		}
	}

	for _, c := range []struct {
		name string
		hit  func()
		want string
	}{
		{"channel start", outcomeOnly(channel, OutcomeHit, 0), "{SpellID: 102} Hit (channel start) (SpellSchool: "},
		{"missed channel start", outcomeOnly(channel, OutcomeMiss, 0), "{SpellID: 102} Miss (SpellSchool: "},
		{"channel hit an absorb takes whole", outcomeOnly(channel, OutcomeHit, 100), "{SpellID: 102} Hit for 0.000 damage (SpellSchool: "},
		{"channel hit with damage", func() { vt.deal(channel, OutcomeHit) }, " damage (SpellSchool: "},
		{"zero-damage hit of no channel", outcomeOnly(vt.strike, OutcomeHit, 0), "{SpellID: 100} Hit for 0.000 damage (SpellSchool: "},
	} {
		if line := vt.lineOf(t, c.hit); !strings.Contains(line, c.want) {
			t.Errorf("%s: line %q, want it to hold %q", c.name, line, c.want)
		}
	}
}
