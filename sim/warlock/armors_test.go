package warlock

import (
	"math"
	"testing"
)

func TestFelArmorHealingMultiplier(t *testing.T) {
	cases := []struct {
		rank int32
		want float64
	}{
		{0, 1.2},
		{1, 1.22},
		{2, 1.24},
		{3, 1.26},
	}
	for _, c := range cases {
		aegis := 1.0
		if c.rank > 0 {
			aegis = spellData.DemonicAegis.MultiplierAt(c.rank)
		}
		if got := felArmorHealingMultiplier(aegis); math.Abs(got-c.want) > 1e-9 {
			t.Errorf("Demonic Aegis %d/3: Fel Armor healing multiplier = %v, want %v", c.rank, got, c.want)
		}
	}
}
