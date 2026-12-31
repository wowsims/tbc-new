package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

// A leech's heal is a heal spell on its caster: the caster's healing taken scales it, so a -100% healing taken
// effect stops it (EV-0012), and the healing counts as the leech's heal, not as damage or threat on a target.
func TestLeechHealTakesTheCastersHealingTaken(t *testing.T) {
	for _, tc := range []struct {
		name         string
		healingTaken float64
		wantRestored float64
	}{
		{name: "full healing taken", healingTaken: 1, wantRestored: 100},
		{name: "healing taken at -50%", healingTaken: 0.5, wantRestored: 50},
		{name: "healing taken at -100%", healingTaken: 0, wantRestored: 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var heal func(sim *Simulation, dealt float64)
			st := newSchedTest(func(_ *schedTest, char *Character) {
				char.EnableHealthBar()
				heal = char.RegisterLeechHeal(SpellConfig{SpellID: 910600, SpellSchool: SpellSchoolShadow})
			})
			st.fw.stats[stats.Health] = 1000
			st.start()
			unit := &st.fw.Unit
			unit.currentHealth = 500
			unit.PseudoStats.HealingTakenMultiplier = tc.healingTaken
			heal(st.sim, 100)

			if restored := unit.CurrentHealth() - 500; !near(restored, tc.wantRestored) {
				t.Errorf("the heal restored %v health, want %v", restored, tc.wantRestored)
			}
			spell := unit.GetSpell(ActionID{SpellID: 910600, Tag: leechHealTag})
			if metrics := spell.SpellMetrics[unit.UnitIndex]; !near(metrics.TotalHealing, tc.wantRestored) || metrics.TotalDamage != 0 {
				t.Errorf("the heal spell counts %v healing and %v damage, want %v and 0", metrics.TotalHealing, metrics.TotalDamage, tc.wantRestored)
			}
		})
	}
}
