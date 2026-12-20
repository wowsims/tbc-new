package spelldata

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
)

// Rip, Rend, Garrote and Rupture carry the bleed on the spell and miss a bleed-immune target in full.
// Rake and Lacerate carry it on the periodic effect alone, so only their Dot stays off it.
func TestSpellConfigBleedFromTheRow(t *testing.T) {
	withRows(t, generatedSpells)
	for _, id := range []int32{27008, 25208, 26884, 26867} {
		if flags := SpellConfig(&core.Unit{}, Find(id)).Flags; !flags.Matches(core.SpellFlagBleed) || flags.Matches(core.SpellFlagBleedDot) {
			t.Errorf("%d %s: Bleed %t, BleedDot %t, want a bleed in full", id, Find(id).Name, flags.Matches(core.SpellFlagBleed), flags.Matches(core.SpellFlagBleedDot))
		}
	}
	for _, id := range []int32{27003, 33745} {
		if flags := SpellConfig(&core.Unit{}, Find(id)).Flags; flags.Matches(core.SpellFlagBleed) || !flags.Matches(core.SpellFlagBleedDot) {
			t.Errorf("%d %s: Bleed %t, BleedDot %t, want a bleed Dot only", id, Find(id).Name, flags.Matches(core.SpellFlagBleed), flags.Matches(core.SpellFlagBleedDot))
		}
	}
	if SpellConfig(&core.Unit{}, Find(26862)).Flags.Matches(core.SpellFlagBleed | core.SpellFlagBleedDot) {
		t.Error("Sinister Strike is a bleed")
	}
}

// The game files cut every channel the TBC classes register short on damage taken (ChannelInterruptFlags 0x4000),
// which is where their hand-set SpellFlagChannelPushback comes from: Drain Life, Arcane Missiles, Mind Flay,
// Blizzard, Evocation, Hurricane and Hellfire at the ranks the classes use.
func TestSpellConfigChannelPushbackFromTheRow(t *testing.T) {
	withRows(t, generatedSpells)
	for _, id := range []int32{27220, 38699, 25387, 27085, 12051, 27012, 27213} {
		if flags := SpellConfig(&core.Unit{}, Find(id)).Flags; !flags.Matches(core.SpellFlagChanneled | core.SpellFlagChannelPushback) {
			t.Errorf("%d %s: Channeled %t, ChannelPushback %t, want both", id, Find(id).Name, flags.Matches(core.SpellFlagChanneled), flags.Matches(core.SpellFlagChannelPushback))
		}
	}
}
