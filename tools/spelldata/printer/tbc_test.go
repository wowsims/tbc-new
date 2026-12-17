package printer

import (
	"strings"
	"testing"
)

// Rows of the generated TBC store, read the way the editor hover and `go run ./tools/spelldata <id>`
// read them: the fixed amount a one-sided effect states, and the range a rolled one spans at level 70.
func TestRowReadsTheTBCStore(t *testing.T) {
	cases := []struct {
		id    int32
		wants []string
	}{
		{27216, []string{"27216 Corruption (Rank 8)", "150 shadow damage every 3 s", "base=149 dice=1", "370 mana"}},
		{25306, []string{"25306 Fireball (Rank 12)", "611–776 fire damage", "dice=165", "https://www.wowhead.com/tbc/spell=25306"}},
	}
	for _, c := range cases {
		text, ok := Row(c.id)
		if !ok {
			t.Fatalf("Row(%d) found no row", c.id)
		}
		for _, want := range c.wants {
			if !strings.Contains(text, want) {
				t.Errorf("Row(%d) does not state %q:\n%s", c.id, want, text)
			}
		}
	}
	if _, ok := Row(1); ok {
		t.Error("Row(1) found a row for an id the store does not carry")
	}
}

// The modes tools/spelldata/README.md gives, on the TBC store: -json, -expr, a SpellConfig and a
// SpellModConfig through -config.
func TestModesReadTheTBCStore(t *testing.T) {
	cases := []struct {
		args  []string
		wants []string
	}{
		{[]string{"27216", "-json"}, []string{`"id": 27216`, `"rank": "Rank 8"`, `"wowhead": "https://www.wowhead.com/tbc/spell=27216"`}},
		{[]string{"-expr", "spelldata.MustFind(27216).EffectN(1).Average()"}, []string{"Average() = 150"}},
		{[]string{"-config", "spelldata.SpellConfig(&core.Unit{}, spelldata.MustFind(27216), spelldata.Magic(core.ProcMaskSpellDamage))"},
			[]string{"SpellConfig of 27216 Corruption (Rank 8)", "ManaCost.FlatCost", "370"}},
		{[]string{"-config", "core.SpellModConfig{Kind: core.SpellMod_BonusCrit_Percent, ProcMask: core.ProcMaskMelee}"},
			[]string{"SpellMod_BonusCrit_Percent", "ProcMaskMeleeMHAuto"}},
	}
	for _, c := range cases {
		var out strings.Builder
		if err := Run(c.args, &out); err != nil {
			t.Fatalf("%v: %v", c.args, err)
		}
		for _, want := range c.wants {
			if !strings.Contains(out.String(), want) {
				t.Errorf("%v does not state %q:\n%s", c.args, want, out.String())
			}
		}
	}
}
