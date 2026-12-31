package core

// The client form a unit is in: SpellShapeshiftForm.ID, which SpellShapeshift masks name by bit ID-1. Zero is no
// form. dbcenums.ShapeshiftForm is the same number; core keeps its own so the sim does not link dbcenums' name tables.
type ShapeshiftForm uint8

// The forms whose SpellShapeshiftForm.Flags set bit 1, dbcenums' generated stanceForms.
const stanceForms uint64 = 0x68070002

// The bit a SpellShapeshift mask names this form by. No form has no bit.
func (form ShapeshiftForm) Mask() uint64 {
	if form == 0 {
		return 0
	}
	return 1 << (form - 1)
}

// A stance, in which a spell that names no form can be cast, rather than a shapeshift, in which it cannot.
func (form ShapeshiftForm) IsStance() bool {
	return stanceForms&form.Mask() != 0
}

// What the client requires of the caster's form and auras.
type CastRequirement struct {
	Forms, ExcludedForms          uint64 // SpellShapeshift masks, bit form-1
	CasterForm                    bool   // castable with no form even though Forms names some
	NotShapeshifted               bool   // not castable in a shapeshift (a form that is not a stance)
	CasterAura, ExcludeCasterAura int32  // aura spell id that must / must not be active on the caster
}

func InForms(forms ...ShapeshiftForm) CastRequirement {
	var r CastRequirement
	for _, form := range forms {
		r.Forms |= form.Mask()
	}
	return r
}

func (r CastRequirement) Excluding(forms ...ShapeshiftForm) CastRequirement {
	for _, form := range forms {
		r.ExcludedForms |= form.Mask()
	}
	return r
}

func (r CastRequirement) OrCasterForm() CastRequirement {
	r.CasterForm = true
	return r
}

func (r CastRequirement) allowsForm(form ShapeshiftForm) bool {
	bit := form.Mask()
	if bit&r.ExcludedForms != 0 {
		return false
	}
	if bit&r.Forms != 0 {
		return true
	}
	if form != 0 && !form.IsStance() {
		return !r.NotShapeshifted && r.Forms == 0
	}
	return r.Forms == 0 || r.CasterForm
}

func (unit *Unit) aurasBySpellID(spellID int32) []*Aura {
	if spellID == 0 {
		return nil
	}
	var auras []*Aura
	for _, aura := range unit.auras {
		if aura.ActionID.SpellID == spellID {
			auras = append(auras, aura)
		}
	}
	return auras
}

func (spell *Spell) resolveCasterAuras() {
	spell.casterAuras = spell.Unit.aurasBySpellID(spell.CastRequirement.CasterAura)
	spell.excludeCasterAuras = spell.Unit.aurasBySpellID(spell.CastRequirement.ExcludeCasterAura)
}

func anyAuraActive(auras []*Aura) bool {
	for _, aura := range auras {
		if aura.IsActive() {
			return true
		}
	}
	return false
}

// unshift: castable only once Unit.AutoUnshift has left the current form.
func (spell *Spell) castRequirementFailure() (reason string, unshift bool) {
	r := &spell.CastRequirement
	unit := spell.Unit
	if !r.allowsForm(unit.ShapeshiftForm) {
		if unit.AutoUnshift == nil || !r.allowsForm(0) {
			return "wrong form", false
		}
		unshift = true
	}
	if r.CasterAura != 0 && !anyAuraActive(spell.casterAuras) {
		return "missing caster aura", false
	}
	if r.ExcludeCasterAura != 0 && anyAuraActive(spell.excludeCasterAuras) {
		return "excluded caster aura", false
	}
	return "", unshift
}
