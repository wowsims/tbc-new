package database

import "testing"

func TestConsumableTSName(t *testing.T) {
	for name, want := range map[string]string{
		"Mighty Rage Potion":            "MightyRagePotion",
		"Mad Alchemist's Potion":        "MadAlchemistsPotion",
		"Oronok's Tuber of Spell Power": "OronoksTuberOfSpellPower",
		"Ez-Thro Dynamite II":           "EzThroDynamiteII",
		"M73 Frag Grenade":              "M73FragGrenade",
		"7 Days":                        "Item7Days",
	} {
		if got := consumableTSName(name); got != want {
			t.Errorf("consumableTSName(%q) = %q, want %q", name, got, want)
		}
	}
}
