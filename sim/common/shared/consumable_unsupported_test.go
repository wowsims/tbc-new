package shared

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/spelldata"
)

// What the potion builder runs from a row, by the spell the item casts, and what stops it.
func TestConsumableUnsupportedNamesWhatStopsIt(t *testing.T) {
	for _, tc := range []struct {
		name            string
		spellID         int32
		reason          string
		power, survival bool
	}{
		{"Super Mana Potion", 28499, "", true, false},
		{"Super Healing Potion", 28495, "", false, true},
		{"Super Rejuvenation Potion", 28517, "", true, true},
		{"Mighty Rage Potion", 17528, "", true, false},
		{"Haste Potion", 28507, "", false, false},
		{"Major Fire Protection Potion", 28511, "", false, true},
		{"Fel Mana Potion, with the Fel Ache it triggers", 38929, "", true, false},
		{"Demonic Rune, with the damage to its user", 16666, "", true, false},
		{"Major Dreamless Sleep Potion, a stun", 28504, "A_MOD_STUN", true, true},
		{"Shrouding Potion", 28548, "E_THREAT", false, false},
		{"Sporeling Snack, cast on the pet", 33272, "implicit target 5", false, false},
		{"an item whose spell the store lacks", 1, "no row in the store", false, false},
	} {
		row := spelldata.Find(tc.spellID)
		reasons := strings.Join(ConsumableUnsupported(row), "; ")
		if tc.reason == "" && reasons != "" || !strings.Contains(reasons, tc.reason) {
			t.Errorf("%s: unsupported for %q, want %q", tc.name, reasons, tc.reason)
		}
		if power, survival := ConsumableRestores(row); power != tc.power || survival != tc.survival {
			t.Errorf("%s: restores power %t, heals or absorbs %t, want %t and %t", tc.name, power, survival, tc.power, tc.survival)
		}
	}
}

// What the stat builder puts up from a row, and what stops it.
func TestStatConsumableUnsupportedNamesWhatStopsIt(t *testing.T) {
	for _, tc := range []struct {
		name    string
		spellID int32
		reason  string
	}{
		{"Flask of Relentless Assault", 28520, ""},
		{"Elixir of Demonslaying, against Demons alone", 11406, ""},
		{"Elixir of Major Fortitude, whose health regen the sim does not keep", 39625, ""},
		{"Spicy Crawdad, through the Well Fed its seated Food triggers", 33258, ""},
		{"Gift of Arthas, a proc", 11371, "A_PROC_TRIGGER_SPELL"},
		{"Shattrath Flask of Relentless Assault, a dummy", 41608, "A_DUMMY"},
	} {
		reasons := strings.Join(StatConsumableUnsupported(spelldata.Find(tc.spellID)), "; ")
		if tc.reason == "" && reasons != "" || !strings.Contains(reasons, tc.reason) {
			t.Errorf("%s: unsupported for %q, want %q", tc.name, reasons, tc.reason)
		}
	}
}
