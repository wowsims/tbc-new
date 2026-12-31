package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// Each aura and spell is filed by the phase that registered it, unless it names its own source, and a
// major cooldown's buff is filed with the cooldown whatever registered it. A spell a talent grants
// stays with the class's own spells. An ICD trigger with no action of its own is listed apart, by the action it procs from.
func TestActionCategories(t *testing.T) {
	const procAuraID, onUseID, onUseAuraID, talentAuraID, ownAuraID, talentSpellID, triggerID = 999102, 999103, 999104, 999105, 999106, 999107, 999108
	st := newSchedTest(func(_ *schedTest, char *Character) {
		char.WithSource(SourceItem, func() {
			char.RegisterAura(Aura{Label: "Category Proc", ActionID: ActionID{SpellID: procAuraID}, Duration: time.Second})
			char.RegisterAura(Aura{Label: "Category Trigger", ActionIDForProc: ActionID{SpellID: triggerID}, Duration: NeverExpires, Icd: &Cooldown{Timer: char.NewTimer(), Duration: time.Second}})

			onUseAura := char.RegisterAura(Aura{Label: "Category On-Use", ActionID: ActionID{SpellID: onUseAuraID}, Duration: time.Second})
			char.AddMajorCooldown(MajorCooldown{Type: CooldownTypeDPS, Spell: char.RegisterSpell(SpellConfig{
				SpellID:         onUseID,
				Flags:           SpellFlagNoOnCastComplete,
				Cast:            CastConfig{CD: Cooldown{Timer: char.NewTimer(), Duration: time.Minute}},
				ApplyEffects:    func(sim *Simulation, _ *Unit, _ *Spell) { onUseAura.Activate(sim) },
				RelatedSelfBuff: onUseAura,
			})})

			char.RegisterAura(Aura{Label: "Category Talent", ActionID: ActionID{SpellID: talentAuraID}, Source: SourceTalent})
			char.RegisterAura(Aura{Label: "Category Own", ActionID: ActionID{SpellID: ownAuraID}, Source: SourceNone})
			char.RegisterSpell(SpellConfig{SpellID: talentSpellID, Flags: SpellFlagAPL, Source: SourceTalent})
		})
	})

	metadata := st.fw.GetMetadata()
	type listed struct {
		list string
		id   int32
	}
	got := map[listed]proto.ActionCategory{}
	for _, aura := range metadata.Auras {
		got[listed{"aura", aura.Id.GetSpellId()}] = aura.Category
	}
	for _, aura := range metadata.IcdAuras {
		got[listed{"ICD trigger", aura.Id.GetSpellId()}] = aura.Category
	}
	for _, spell := range metadata.Spells {
		got[listed{"spell", spell.Id.GetSpellId()}] = spell.Category
	}

	for entry, want := range map[listed]proto.ActionCategory{
		{"aura", procAuraID}:       proto.ActionCategory_ActionCategoryItem,
		{"aura", onUseAuraID}:      proto.ActionCategory_ActionCategoryCooldown,
		{"spell", onUseID}:         proto.ActionCategory_ActionCategoryCooldown,
		{"aura", talentAuraID}:     proto.ActionCategory_ActionCategoryTalent,
		{"aura", ownAuraID}:        proto.ActionCategory_ActionCategoryUnknown,
		{"spell", talentSpellID}:   proto.ActionCategory_ActionCategoryUnknown,
		{"ICD trigger", triggerID}: proto.ActionCategory_ActionCategoryItem,
	} {
		if category, ok := got[entry]; !ok || category != want {
			t.Errorf("%s %d: listed %t as %v, want %v", entry.list, entry.id, ok, category, want)
		}
	}
	if _, ok := got[listed{"aura", triggerID}]; ok {
		t.Errorf("the ICD trigger %d is listed with the auras, which no aura value finds it by", triggerID)
	}
}
