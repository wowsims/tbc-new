package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
)

// A meta gem's activation requirement: at least Min* gems of each colour and, for the
// compare-colour metas, strictly more CompareColorGreater gems than CompareColorLesser.
type MetaGemCondition struct {
	MinRed              int
	MinYellow           int
	MinBlue             int
	CompareColorGreater proto.GemColor
	CompareColorLesser  proto.GemColor
}

// Mirrors the conditions in ui/sim/proto/gems.ts.
var MetaGemConditions = map[int32]MetaGemCondition{
	25899: {MinRed: 2, MinYellow: 2, MinBlue: 2},
	34220: {MinBlue: 2},
	25890: {MinRed: 2, MinYellow: 2, MinBlue: 2},
	35503: {MinRed: 3},
	35501: {MinYellow: 1, MinBlue: 2},
	32641: {MinYellow: 3},
	25901: {MinRed: 2, MinYellow: 2, MinBlue: 2},
	25896: {MinBlue: 3},
	32409: {MinRed: 2, MinYellow: 2, MinBlue: 2},
	25894: {MinRed: 1, MinYellow: 2},
	28557: {MinRed: 1, MinYellow: 2},
	28556: {MinRed: 1, MinYellow: 2},
	25898: {MinBlue: 5},
	32410: {MinRed: 2, MinYellow: 2, MinBlue: 2},
	25897: {CompareColorGreater: proto.GemColor_GemColorRed, CompareColorLesser: proto.GemColor_GemColorBlue},
	25895: {CompareColorGreater: proto.GemColor_GemColorRed, CompareColorLesser: proto.GemColor_GemColorYellow},
	25893: {CompareColorGreater: proto.GemColor_GemColorBlue, CompareColorLesser: proto.GemColor_GemColorYellow},
	32640: {CompareColorGreater: proto.GemColor_GemColorBlue, CompareColorLesser: proto.GemColor_GemColorYellow},
}

func (condition MetaGemCondition) isMet(red, yellow, blue int) bool {
	if red < condition.MinRed || yellow < condition.MinYellow || blue < condition.MinBlue {
		return false
	}
	if condition.CompareColorGreater == proto.GemColor_GemColorUnknown {
		return true
	}
	count := func(color proto.GemColor) int {
		switch color {
		case proto.GemColor_GemColorRed:
			return red
		case proto.GemColor_GemColorYellow:
			return yellow
		default:
			return blue
		}
	}
	return count(condition.CompareColorGreater) > count(condition.CompareColorLesser)
}

// Whether a gem of this colour counts towards a meta requirement for red, yellow and blue, as the
// UI's gemMatchesSocket counts it: a hybrid counts for both its colours, a prismatic for all three.
func MetaGemRequirementColors(color proto.GemColor) (red, yellow, blue bool) {
	switch color {
	case proto.GemColor_GemColorRed:
		return true, false, false
	case proto.GemColor_GemColorYellow:
		return false, true, false
	case proto.GemColor_GemColorBlue:
		return false, false, true
	case proto.GemColor_GemColorOrange:
		return true, true, false
	case proto.GemColor_GemColorGreen:
		return false, true, true
	case proto.GemColor_GemColorPurple:
		return true, false, true
	case proto.GemColor_GemColorPrismatic:
		return true, true, true
	default:
		return false, false, false
	}
}

// Sets each item's MetaGemDisabled from the gems the spec holds, so a meta gem whose requirement is
// unmet grants nothing, as the UI flags it before a sim (Gear.hasInactiveMetaGem). Any flag already
// on the spec is overwritten: it may have been decided for gems that have since changed. Gems are
// looked up in the loaded database; a meta gem without a known condition counts as active.
func SetMetaGemDisabledFromGems(spec *proto.EquipmentSpec) {
	var metaGemID int32
	red, yellow, blue := 0, 0, 0
	for _, item := range spec.GetItems() {
		for _, gemID := range item.GetGems() {
			if gemID == 0 {
				continue
			}
			gem, ok := GetGemByID(gemID)
			if !ok {
				continue
			}
			if gem.Color == proto.GemColor_GemColorMeta {
				if metaGemID == 0 {
					metaGemID = gemID
				}
				continue
			}
			isRed, isYellow, isBlue := MetaGemRequirementColors(gem.Color)
			if isRed {
				red++
			}
			if isYellow {
				yellow++
			}
			if isBlue {
				blue++
			}
		}
	}

	inactive := false
	if condition, ok := MetaGemConditions[metaGemID]; ok {
		inactive = !condition.isMet(red, yellow, blue)
	}
	for _, item := range spec.GetItems() {
		if item != nil {
			item.MetaGemDisabled = inactive
		}
	}
}
