package overrides

import "github.com/wowsims/tbc/sim/core/proto"

// One tier's tokens, by the slot of the piece each buys, and the sets whose pieces they buy.
type Tier struct {
	Tokens map[int32]proto.ItemType
	Sets   []int32
}

// A vendor trades a token for its slot's piece of each set of its tier that the token's AllowableClass covers. The
// tiers stay apart because T4 and T5 share their slots and class masks. No link from a token to its pieces in game
// files. ItemExtendedCost names each token as a cost, but not the item it buys.
var Tiers = []Tier{
	{ // T4
		Tokens: map[int32]proto.ItemType{
			29753: proto.ItemType_ItemTypeChest,    // Chestguard of the Fallen Defender
			29754: proto.ItemType_ItemTypeChest,    // Chestguard of the Fallen Champion
			29755: proto.ItemType_ItemTypeChest,    // Chestguard of the Fallen Hero
			29756: proto.ItemType_ItemTypeHands,    // Gloves of the Fallen Hero
			29757: proto.ItemType_ItemTypeHands,    // Gloves of the Fallen Champion
			29758: proto.ItemType_ItemTypeHands,    // Gloves of the Fallen Defender
			29759: proto.ItemType_ItemTypeHead,     // Helm of the Fallen Hero
			29760: proto.ItemType_ItemTypeHead,     // Helm of the Fallen Champion
			29761: proto.ItemType_ItemTypeHead,     // Helm of the Fallen Defender
			29762: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Fallen Hero
			29763: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Fallen Champion
			29764: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Fallen Defender
			29765: proto.ItemType_ItemTypeLegs,     // Leggings of the Fallen Hero
			29766: proto.ItemType_ItemTypeLegs,     // Leggings of the Fallen Champion
			29767: proto.ItemType_ItemTypeLegs,     // Leggings of the Fallen Defender
		},
		Sets: []int32{
			621, // Netherblade
			624, // Justicar Raiment
			625, // Justicar Armor
			626, // Justicar Battlegear
			631, // Cyclone Raiment
			632, // Cyclone Regalia
			633, // Cyclone Harness
			638, // Malorne Raiment
			639, // Malorne Regalia
			640, // Malorne Harness
			645, // Voidheart Raiment
			648, // Aldor Regalia
			651, // Demon Stalker Armor
			654, // Warbringer Armor
			655, // Warbringer Battlegear
			663, // Incarnate Raiment
			664, // Incarnate Regalia
		},
	},
	{ // T5
		Tokens: map[int32]proto.ItemType{
			30236: proto.ItemType_ItemTypeChest,    // Chestguard of the Vanquished Champion
			30237: proto.ItemType_ItemTypeChest,    // Chestguard of the Vanquished Defender
			30238: proto.ItemType_ItemTypeChest,    // Chestguard of the Vanquished Hero
			30239: proto.ItemType_ItemTypeHands,    // Gloves of the Vanquished Champion
			30240: proto.ItemType_ItemTypeHands,    // Gloves of the Vanquished Defender
			30241: proto.ItemType_ItemTypeHands,    // Gloves of the Vanquished Hero
			30242: proto.ItemType_ItemTypeHead,     // Helm of the Vanquished Champion
			30243: proto.ItemType_ItemTypeHead,     // Helm of the Vanquished Defender
			30244: proto.ItemType_ItemTypeHead,     // Helm of the Vanquished Hero
			30245: proto.ItemType_ItemTypeLegs,     // Leggings of the Vanquished Champion
			30246: proto.ItemType_ItemTypeLegs,     // Leggings of the Vanquished Defender
			30247: proto.ItemType_ItemTypeLegs,     // Leggings of the Vanquished Hero
			30248: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Vanquished Champion
			30249: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Vanquished Defender
			30250: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Vanquished Hero
		},
		Sets: []int32{
			622, // Deathmantle
			627, // Crystalforge Raiment
			628, // Crystalforge Armor
			629, // Crystalforge Battlegear
			634, // Cataclysm Raiment
			635, // Cataclysm Regalia
			636, // Cataclysm Harness
			641, // Nordrassil Harness
			642, // Nordrassil Raiment
			643, // Nordrassil Regalia
			646, // Corruptor Raiment
			649, // Tirisfal Regalia
			652, // Rift Stalker Armor
			656, // Destroyer Armor
			657, // Destroyer Battlegear
			665, // Avatar Raiment
			666, // Avatar Regalia
		},
	},
	{ // T6
		Tokens: map[int32]proto.ItemType{
			31089: proto.ItemType_ItemTypeChest,    // Chestguard of the Forgotten Conqueror
			31090: proto.ItemType_ItemTypeChest,    // Chestguard of the Forgotten Vanquisher
			31091: proto.ItemType_ItemTypeChest,    // Chestguard of the Forgotten Protector
			31092: proto.ItemType_ItemTypeHands,    // Gloves of the Forgotten Conqueror
			31093: proto.ItemType_ItemTypeHands,    // Gloves of the Forgotten Vanquisher
			31094: proto.ItemType_ItemTypeHands,    // Gloves of the Forgotten Protector
			31095: proto.ItemType_ItemTypeHead,     // Helm of the Forgotten Protector
			31096: proto.ItemType_ItemTypeHead,     // Helm of the Forgotten Vanquisher
			31097: proto.ItemType_ItemTypeHead,     // Helm of the Forgotten Conqueror
			31098: proto.ItemType_ItemTypeLegs,     // Leggings of the Forgotten Conqueror
			31099: proto.ItemType_ItemTypeLegs,     // Leggings of the Forgotten Vanquisher
			31100: proto.ItemType_ItemTypeLegs,     // Leggings of the Forgotten Protector
			31101: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Forgotten Conqueror
			31102: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Forgotten Vanquisher
			31103: proto.ItemType_ItemTypeShoulder, // Pauldrons of the Forgotten Protector
			34848: proto.ItemType_ItemTypeWrist,    // Bracers of the Forgotten Conqueror
			34851: proto.ItemType_ItemTypeWrist,    // Bracers of the Forgotten Protector
			34852: proto.ItemType_ItemTypeWrist,    // Bracers of the Forgotten Vanquisher
			34853: proto.ItemType_ItemTypeWaist,    // Belt of the Forgotten Conqueror
			34854: proto.ItemType_ItemTypeWaist,    // Belt of the Forgotten Protector
			34855: proto.ItemType_ItemTypeWaist,    // Belt of the Forgotten Vanquisher
			34856: proto.ItemType_ItemTypeFeet,     // Boots of the Forgotten Conqueror
			34857: proto.ItemType_ItemTypeFeet,     // Boots of the Forgotten Protector
			34858: proto.ItemType_ItemTypeFeet,     // Boots of the Forgotten Vanquisher
		},
		Sets: []int32{
			668, // Slayer's Armor
			669, // Gronnstalker's Armor
			670, // Malefic Raiment
			671, // Tempest Regalia
			672, // Onslaught Battlegear
			673, // Onslaught Armor
			674, // Absolution Regalia
			675, // Vestments of Absolution
			676, // Thunderheart Harness
			677, // Thunderheart Regalia
			678, // Thunderheart Raiment
			679, // Lightbringer Armor
			680, // Lightbringer Battlegear
			681, // Lightbringer Raiment
			682, // Skyshatter Harness
			683, // Skyshatter Raiment
			684, // Skyshatter Regalia
		},
	},
}
