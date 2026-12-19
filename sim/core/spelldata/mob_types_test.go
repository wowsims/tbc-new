package spelldata

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func TestMobTypesReadsTheCreatureTypeMask(t *testing.T) {
	for mask, want := range map[int32][]proto.MobType{
		4:   {proto.MobType_MobTypeDemon},
		32:  {proto.MobType_MobTypeUndead},
		36:  {proto.MobType_MobTypeDemon, proto.MobType_MobTypeUndead},
		128: nil,
		256: {proto.MobType_MobTypeMechanical},
		// Monster Slaying, Murder and Crusade, as their talents name the mob types by hand.
		19:  {proto.MobType_MobTypeBeast, proto.MobType_MobTypeDragonkin, proto.MobType_MobTypeGiant},
		211: {proto.MobType_MobTypeBeast, proto.MobType_MobTypeDragonkin, proto.MobType_MobTypeGiant, proto.MobType_MobTypeHumanoid},
		108: {proto.MobType_MobTypeDemon, proto.MobType_MobTypeElemental, proto.MobType_MobTypeUndead, proto.MobType_MobTypeHumanoid},
	} {
		if got := MobTypes(mask); !slices.Equal(got, want) {
			t.Errorf("MobTypes(%d) = %v, want %v", mask, got, want)
		}
	}
}

// Mark of the Champion's equip spells, as the game files state them: attack power against Undead and
// Demons in melee and at range, and spell damage alone.
func TestTheVersusAurasGiveTheirStatsAgainstTheMaskedMobTypes(t *testing.T) {
	withRows(t, generatedSpells)
	for _, c := range []struct {
		spellID int32
		want    stats.Stats
	}{
		{29112, stats.Stats{stats.AttackPower: 150, stats.RangedAttackPower: 150}},
		{29113, stats.Stats{stats.SpellDamage: 85}},
	} {
		var got stats.Stats
		spell := MustFind(c.spellID)
		for i := range spell.Effects {
			effect := &spell.Effects[i]
			if !IsVersusAura(effect.Aura) {
				continue
			}
			if mobTypes := MobTypes(effect.Misc); !slices.Equal(mobTypes, []proto.MobType{proto.MobType_MobTypeDemon, proto.MobType_MobTypeUndead}) {
				t.Errorf("spell %d names %v, want Demons and Undead", c.spellID, mobTypes)
			}
			got = got.Add(VersusAura(effect.Aura).Bonus(effect.BaseValue()))
		}
		if got != c.want {
			t.Errorf("spell %d gives %v against them, want %v", c.spellID, got, c.want)
		}
	}
	if IsVersusAura(dbcenums.A_MOD_STAT) {
		t.Error("A_MOD_STAT counts as a versus aura")
	}
}
