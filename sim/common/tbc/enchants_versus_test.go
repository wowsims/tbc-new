package tbc

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/spelldata"
)

// The slayer enchants' amounts and creature types, and Demonslaying's damage and target, are the spell
// store's: the registrations state them by hand so the sim binary does not carry the store.
func TestVersusEnchantsMatchTheirSpells(t *testing.T) {
	for _, c := range []struct {
		spellID int32
		damage  float64
		mask    int32
	}{
		{7784, 2, 1},  // Minor Beastslayer: Beasts
		{13650, 6, 1}, // Lesser Beastslayer: Beasts
		{13651, 6, 8}, // Lesser Elemental Slayer: Elementals
	} {
		effect := spelldata.MustFind(c.spellID).EffectN(1)
		if effect.Aura != dbcenums.A_MOD_DAMAGE_DONE_CREATURE || effect.Average() != c.damage || effect.Misc != c.mask {
			t.Errorf("%d: aura %v of %v against mask %d, want damage done of %v against mask %d", c.spellID, effect.Aura, effect.Average(), effect.Misc, c.damage, c.mask)
		}
	}

	smiteDemon := spelldata.MustFind(13907)
	if damage := smiteDemon.EffectN(1); damage.Type != dbcenums.E_SCHOOL_DAMAGE || damage.Min() != 75 || damage.Max() != 125 ||
		smiteDemon.TargetCreatureType != 4 {
		t.Errorf("Smite Demon deals %v to %v against creature mask %d, want 75 to 125 against Demons (4)", damage.Min(), damage.Max(), smiteDemon.TargetCreatureType)
	}
}
