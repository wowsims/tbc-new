package core

import (
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The targets a versus effect names: any of the mob types.
type VersusTargets struct {
	MobTypes []proto.MobType
}

// Whether the unit is of one of the mob types.
func (targets VersusTargets) Matches(unit *Unit) bool {
	return slices.Contains(targets.MobTypes, unit.MobType)
}

// Whether the targets name no mob type.
func (targets VersusTargets) IsEmpty() bool {
	return len(targets.MobTypes) == 0
}

// Whether any of the units is one of the targets.
func (targets VersusTargets) AnyIn(units []*Unit) bool {
	return slices.ContainsFunc(units, targets.Matches)
}

// A factor a spell deals or restores against a target of any of the mob types, once however many of
// them the target is. The spell states the factor, and only its tooltip names the targets.
type VersusBonus struct {
	VersusTargets
	Multiplier float64
}

// The factor against the target, 1 where it is none of the mob types or there is no bonus.
func (bonus *VersusBonus) Against(target *Unit) float64 {
	if bonus != nil && bonus.Matches(target) {
		return bonus.Multiplier
	}
	return 1
}

// The proc that casts a spell, where it fires only against the targets the bonus names or more often
// against them, for the combat log to name on the spell's hits on them. The bonus's Multiplier is how
// many times likelier the proc is against them, 0 where it fires against no other target.
type VersusProc struct {
	Source ActionID
	VersusBonus
}

// The factor a source's spell deals, restores or adds against the mob types, kept for the stats sheet
// under the source: an item, or the spell of a set bonus or an enchant.
func (character *Character) RegisterVersus(source ActionID, kind proto.VersusEffectKind, bonus VersusBonus) *VersusBonus {
	character.versusEffects = append(character.versusEffects, &proto.VersusEffect{Source: source.ToProto(), Kind: kind,
		MobTypes: bonus.MobTypes, Multiplier: bonus.Multiplier})
	return &bonus
}

// The proc of a source's spell that fires against the targets alone, kept for the stats sheet.
func (character *Character) RegisterVersusProc(source ActionID, targets VersusTargets) *VersusProc {
	bonus := character.RegisterVersus(source, proto.VersusEffectKind_VersusEffectKindProcOnly, VersusBonus{VersusTargets: targets})
	return &VersusProc{Source: source, VersusBonus: *bonus}
}

// Lists an expiring aura's stats against the mob types on the stats sheet, whose own versus stats show
// them only while it is up. A build-phase aura shows there already. Each stat is listed, also two
// against the same mob types.
func (aura *Aura) RegisterVersusStats(source ActionID, bonus stats.Stats, mobTypes []proto.MobType) {
	statMap := versusStatMap(bonus)
	if aura.Duration == NeverExpires || aura.BuildPhase != CharacterBuildPhaseNone || len(statMap) == 0 || len(mobTypes) == 0 {
		return
	}
	aura.Unit.versusEffects = append(aura.Unit.versusEffects, &proto.VersusEffect{Source: source.ToProto(),
		Kind: proto.VersusEffectKind_VersusEffectKindStats, MobTypes: mobTypes, Stats: statMap})
}

// Runs apply, which registers the effects of a set bonus or of items only the item swap set holds, and
// leaves the factors it registers off the stats sheet.
func (character *Character) registerSwapOnly(apply func()) {
	start := len(character.versusEffects)
	apply()
	character.versusEffects = character.versusEffects[:start]
}

// The registered versus effects, leaving out an item source the character does not wear and naming each worn one.
func (character *Character) versusEffectsProto() []*proto.VersusEffect {
	var effects []*proto.VersusEffect
	for _, effect := range character.versusEffects {
		if itemID := effect.Source.GetItemId(); itemID != 0 {
			slot := slices.IndexFunc(character.Equipment[:], func(item Item) bool { return item.ID == itemID })
			if slot < 0 {
				continue
			}
			effect.ItemId, effect.ItemName = itemID, character.Equipment[slot].Name
		}
		effects = append(effects, effect)
	}
	return effects
}
