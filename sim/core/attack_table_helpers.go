package core

import (
	"maps"
	"math"
	"math/bits"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The attack tables exist once the environment is set up, so the Unit helpers act on the tables of
// that moment: a caller runs them from a post-finalize effect or an aura's gain and expire.

// What the unit has against one mob type. The attack tables hold it only for the defenders the
// encounter has, so the helpers below keep it per mob type as well, from the moment the tables exist,
// for the stats sheet to list every mob type whatever the targets are. Nothing in combat reads it.
type mobTypeBonus struct {
	stats            stats.Stats
	damageMultiplier float64
	critMultiplier   float64
}

// One source's share of the unit's bonus against one mob type, for the combat log and the stats sheet
// to name the sources of a versus bonus. A share taken back off stays in the list at its neutral value.
type versusSource struct {
	source  ActionID
	mobType proto.MobType
	mobTypeBonus
}

// Changes every attack table whose defender is of one of the mob types, then the unit's bonus against
// each mob type and the source's share of it, once per mob type however often the list names it, as
// the attack tables count it.
func (unit *Unit) changeVersus(source ActionID, mobTypes []proto.MobType, changeTable func(at *AttackTable), change func(bonus *mobTypeBonus)) {
	if unit.AttackTables == nil {
		return
	}
	targets := VersusTargets{MobTypes: mobTypes}
	for _, at := range unit.AttackTables {
		if targets.Matches(at.Defender) {
			changeTable(at)
		}
	}
	if unit.mobTypeBonuses == nil {
		unit.mobTypeBonuses = make(map[proto.MobType]*mobTypeBonus)
	}
	for i, mobType := range mobTypes {
		if slices.Index(mobTypes, mobType) < i {
			continue
		}
		bonus := unit.mobTypeBonuses[mobType]
		if bonus == nil {
			bonus = &mobTypeBonus{damageMultiplier: 1, critMultiplier: 1}
			unit.mobTypeBonuses[mobType] = bonus
		}
		change(bonus)
		change(&unit.versusSource(source, mobType).mobTypeBonus)
	}
}

func (unit *Unit) versusSource(source ActionID, mobType proto.MobType) *versusSource {
	for _, share := range unit.versusSources {
		if share.source == source && share.mobType == mobType {
			return share
		}
	}
	share := &versusSource{source: source, mobType: mobType, damageMultiplier: 1, critMultiplier: 1}
	unit.versusSources = append(unit.versusSources, share)
	return share
}

// Adds stats the unit has against every defender of the mob types. A negative bonus takes them away.
// The source is the item or spell the combat log names for them.
func (unit *Unit) AddMobTypeBonusStats(source ActionID, bonus stats.Stats, mobTypes ...proto.MobType) {
	unit.changeVersus(source, mobTypes,
		func(at *AttackTable) { at.VersusStats = at.VersusStats.Add(bonus) },
		func(versus *mobTypeBonus) { versus.stats = versus.stats.Add(bonus) })
}

// An item's stats against mob types, its enchant's included, every copy worn counting. A sign of -1
// takes them off.
func (character *Character) addItemMobTypeStats(item *Item, sign float64) {
	for _, versus := range item.ScalingOptions[0].GetMobTypeStats() {
		character.AddMobTypeBonusStats(ActionID{ItemID: item.ID}, stats.FromProtoMap(versus.Stats).Multiply(sign), versus.MobTypes...)
	}
	if versus, ok := enchantMobTypeStats[item.Enchant.EffectID]; ok {
		character.AddMobTypeBonusStats(versus.source, versus.bonus.Multiply(sign), versus.mobTypes...)
	}
}

// The stats an enchant grants against mob types, by its effect ID.
type enchantVersusStats struct {
	source   ActionID
	bonus    stats.Stats
	mobTypes []proto.MobType
}

var enchantMobTypeStats = map[int32]enchantVersusStats{}

// Registers an enchant whose effect is stats against the mob types: each item carrying it adds them on
// equip and takes them off on swap, as the item's own mob type stats do, and the stats sheet lists them
// under the source, the enchant's equip spell.
func NewEnchantMobTypeStats(effectID int32, source ActionID, bonus stats.Stats, mobTypes ...proto.MobType) {
	NewEnchantEffect(effectID, func(Agent) {})
	enchantMobTypeStats[effectID] = enchantVersusStats{source: source, bonus: bonus, mobTypes: mobTypes}
}

// Multiplies the damage the unit deals to every defender of the mob types; 1/mult takes the
// multiplier back off. The source is the item or spell the combat log names for it.
func (unit *Unit) MultiplyDamageVersus(source ActionID, mult float64, mobTypes ...proto.MobType) {
	unit.changeVersus(source, mobTypes,
		func(at *AttackTable) { at.DamageDealtMultiplier *= mult },
		func(versus *mobTypeBonus) { versus.damageMultiplier *= mult })
}

// Multiplies the crit damage the unit deals to every defender of the mob types on top of the damage
// multiplier. Passing 1/mult takes it back off. The source is the item or spell the combat log names for it.
func (unit *Unit) MultiplyCritDamageVersus(source ActionID, mult float64, mobTypes ...proto.MobType) {
	unit.changeVersus(source, mobTypes,
		func(at *AttackTable) { at.CritMultiplier *= mult },
		func(versus *mobTypeBonus) { versus.critMultiplier *= mult })
}

// Adds to the share of every defender's armor the unit's attacks ignore. A negative delta takes it away.
func (unit *Unit) AddArmorIgnoreFactor(delta float64) {
	for _, at := range unit.AttackTables {
		at.ArmorIgnoreFactor += delta
	}
}

// The stats against the mob types while the aura is up, named in the combat log by the source and
// listed on the stats sheet.
// Returns parent aura for chaining
func (parentAura *Aura) AttachMobTypeBonusStats(source ActionID, bonus stats.Stats, mobTypes ...proto.MobType) *Aura {
	parentAura.RegisterVersusStats(source, bonus, mobTypes)
	parentAura.ApplyOnGain(func(aura *Aura, _ *Simulation) {
		aura.Unit.AddMobTypeBonusStats(source, bonus, mobTypes...)
	})

	parentAura.ApplyOnExpire(func(aura *Aura, _ *Simulation) {
		aura.Unit.AddMobTypeBonusStats(source, bonus.Invert(), mobTypes...)
	})

	if parentAura.IsActive() {
		parentAura.Unit.AddMobTypeBonusStats(source, bonus, mobTypes...)
	}

	return parentAura
}

// A bonus taken back off can leave a rounding error, which counts as none.
const versusEpsilon = 1e-9

// The stats as a proto map, leaving out any that only a rounding error left behind.
func versusStatMap(bonus stats.Stats) map[int32]float64 {
	statMap := map[int32]float64{}
	for stat, value := range bonus[:stats.ProtoStatsLen] {
		if math.Abs(value) > versusEpsilon {
			statMap[int32(stat)] = value
		}
	}
	return statMap
}

func (bonus *mobTypeBonus) isNone(statMap map[int32]float64) bool {
	return len(statMap) == 0 && math.Abs(bonus.damageMultiplier-1) <= versusEpsilon && math.Abs(bonus.critMultiplier-1) <= versusEpsilon
}

// The unit's bonuses against each mob type, leaving out a mob type with none. Each lists its sources'
// shares, leaving out a share that nets to none.
func (unit *Unit) mobTypeBonusesProto() []*proto.MobTypeBonus {
	var bonuses []*proto.MobTypeBonus
	for _, mobType := range slices.Sorted(maps.Keys(unit.mobTypeBonuses)) {
		bonus := unit.mobTypeBonuses[mobType]
		statMap := versusStatMap(bonus.stats)
		if bonus.isNone(statMap) {
			continue
		}
		var sources []*proto.MobTypeBonusSource
		for _, share := range unit.versusSources {
			if share.mobType != mobType {
				continue
			}
			if shareStats := versusStatMap(share.stats); !share.isNone(shareStats) {
				sources = append(sources, &proto.MobTypeBonusSource{
					ActionId:             share.source.ToProto(),
					Stats:                shareStats,
					DamageMultiplier:     share.damageMultiplier,
					CritDamageMultiplier: share.critMultiplier,
				})
			}
		}
		bonuses = append(bonuses, &proto.MobTypeBonus{
			MobType:              mobType,
			Stats:                statMap,
			DamageMultiplier:     bonus.damageMultiplier,
			CritDamageMultiplier: bonus.critMultiplier,
			Sources:              sources,
		})
	}
	return bonuses
}

// The tag the combat log puts after "(Threat: X)" on a damage line, naming every versus bonus the hit
// took against its target, or "" when it took none:
//
//	[Versus Undead: {ItemID: 12345} x1.05; {SpellID: 17670} x2 base; {ItemID: 12345} +81 AttackPower]
//
// The tag opens with a space and "[Versus ", then the target's mob type, then ": ". The entries follow,
// separated by "; ", each an ActionID in the log's {SpellID: n} or {ItemID: n} form, a space, and one
// effect:
//   - "x<m>": a damage multiplier against the mob type, unless the spell ignores attacker modifiers
//     or damage versus creature types;
//   - "x<m> crit": a crit damage multiplier against the mob type, on a crit only;
//   - "x<m> base": the spell's own VersusBonus on its base damage, under the spell's ActionID;
//   - "x<m> proc chance": the proc that cast the spell is m times as likely against the target
//     (VersusProc), under the proc's ActionID;
//   - "proc only": the proc that cast the spell fires only against targets such as this one;
//   - "+<n> <stat>" or "-<n> <stat>": a stat against the mob type the hit's damage read (VersusStat).
//
// A bonus an item grants, from its stats, its equip spell, its proc or its on-use, names the item. One
// from an enchant, a set bonus, a consumable, a talent or a racial names its spell. The kinds come in
// that order, each in the order the sources were added, and one source's stats in the order of the stat
// enum. Mob types are their enum names without the prefix, numbers are rounded to 4 decimals, and no
// part holds ";" or "]", so the tag ends the line at its only "]". A snapshot dot tick names the sources
// up at the tick, not the ones its snapshot took.
func (spell *Spell) versusLogTag(result *SpellResult) string {
	if !result.Landed() || result.Damage <= 0 {
		return ""
	}
	target := result.Target
	var entries []string
	if !spell.Flags.Matches(SpellFlagIgnoreAttackerModifiers | SpellFlagNoDamageVersus) {
		for _, share := range spell.Unit.versusSources {
			if share.mobType == target.MobType && math.Abs(share.damageMultiplier-1) > versusEpsilon {
				entries = append(entries, share.source.String()+" x"+versusNumber(share.damageMultiplier))
			}
		}
	}
	if result.DidCrit() {
		for _, share := range spell.Unit.versusSources {
			if share.mobType == target.MobType && math.Abs(share.critMultiplier-1) > versusEpsilon {
				entries = append(entries, share.source.String()+" x"+versusNumber(share.critMultiplier)+" crit")
			}
		}
	}
	if mult := spell.VersusBonus.Against(target); mult != 1 {
		entries = append(entries, spell.ActionID.String()+" x"+versusNumber(mult)+" base")
	}
	if proc := spell.VersusProc; proc != nil {
		if mult := proc.Against(target); mult == 0 {
			entries = append(entries, proc.Source.String()+" proc only")
		} else if mult != 1 {
			entries = append(entries, proc.Source.String()+" x"+versusNumber(mult)+" proc chance")
		}
	}
	for _, share := range spell.Unit.versusSources {
		if share.mobType != target.MobType {
			continue
		}
		for read := result.versusRead; read != 0; read &= read - 1 {
			stat := stats.Stat(bits.TrailingZeros64(read))
			if value := share.stats[stat]; math.Abs(value) > versusEpsilon {
				entries = append(entries, share.source.String()+" "+signedVersusNumber(value)+" "+stat.StatName())
			}
		}
	}
	if len(entries) == 0 {
		return ""
	}
	return " [Versus " + strings.TrimPrefix(target.MobType.String(), "MobType") + ": " + strings.Join(entries, "; ") + "]"
}

func versusNumber(v float64) string {
	return strconv.FormatFloat(math.Round(v*1e4)/1e4, 'f', -1, 64)
}

func signedVersusNumber(v float64) string {
	num := versusNumber(v)
	if v > 0 {
		num = "+" + num
	}
	return num
}
