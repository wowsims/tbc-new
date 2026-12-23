package dbc

import "testing"

// A damage slot lands as weapon damage alone.
func TestEnchantWeaponDamage(t *testing.T) {
	for _, tc := range []struct {
		name            string
		effects, points []int
		want            float64
	}{
		{"Enchant Weapon - Major Striking", []int{ITEM_ENCHANTMENT_DAMAGE, 0, 0}, []int{7, 0, 0}, 7},
		{"no damage slot", []int{0, 0, 0}, []int{7, 0, 0}, 0},
	} {
		enchant := Enchant{Name: tc.name, Effects: tc.effects, EffectPoints: tc.points, EffectArgs: []int{0, 0, 0}, IsWeaponEnchant: true}
		uiEnchant := enchant.ToProto()
		if uiEnchant.WeaponDamage != tc.want {
			t.Errorf("%s: weapon damage %v, want %v", tc.name, uiEnchant.WeaponDamage, tc.want)
		}
		for stat, value := range uiEnchant.Stats {
			if value != 0 {
				t.Errorf("%s: stat %d is %v, want 0", tc.name, stat, value)
			}
		}
	}
}
