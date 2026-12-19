package reforgeoptimizer

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func equippedMetaGemConstraint(equipment core.Equipment) (core.MetaGemCondition, bool) {
	for _, item := range equipment {
		for _, gem := range item.Gems {
			if gem.ID == 0 || gem.Color != proto.GemColor_GemColorMeta {
				continue
			}
			constraint, ok := core.MetaGemConditions[gem.ID]
			return constraint, ok
		}
	}
	return core.MetaGemCondition{}, false
}

func metaGemColorCounts(equipment core.Equipment) map[proto.GemColor]int {
	counts := make(map[proto.GemColor]int)
	for _, item := range equipment {
		for _, gem := range item.Gems {
			if gem.ID == 0 || gem.Color == proto.GemColor_GemColorMeta {
				continue
			}
			red, yellow, blue := metaGemActivationColorContribution(gem.Color)
			if red != 0 {
				counts[proto.GemColor_GemColorRed] += red
			}
			if yellow != 0 {
				counts[proto.GemColor_GemColorYellow] += yellow
			}
			if blue != 0 {
				counts[proto.GemColor_GemColorBlue] += blue
			}
		}
	}
	return counts
}

func metaGemActivationColorContribution(gemColor proto.GemColor) (red int, yellow int, blue int) {
	switch gemColor {
	case proto.GemColor_GemColorRed:
		return 1, 0, 0
	case proto.GemColor_GemColorYellow:
		return 0, 1, 0
	case proto.GemColor_GemColorBlue:
		return 0, 0, 1
	case proto.GemColor_GemColorOrange:
		return 1, 1, 0
	case proto.GemColor_GemColorGreen:
		return 0, 1, 1
	case proto.GemColor_GemColorPurple:
		return 1, 0, 1
	default:
		return 0, 0, 0
	}
}

func metaGemCountForColor(counts map[proto.GemColor]int, color proto.GemColor) int {
	if counts == nil {
		return 0
	}
	return counts[color]
}
