package database

import (
	"database/sql"
	"fmt"
	"maps"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools/database/dbc"
	"github.com/wowsims/tbc/tools/database/overrides"
)

// An ItemSparse row of a piece an overrides.Tiers set lists.
type tierSetPiece struct {
	id, allowableClass, inventoryType, itemSet int32
}

// The set pieces each token of overrides.Tiers buys, from the game files' rows of the tokens and the sets.
func LoadTierTokenPieces(dbHelper *DBHelper) (map[int32][]int32, error) {
	pieces := map[int32][]int32{}
	for _, tier := range overrides.Tiers {
		tokens, err := LoadRows(dbHelper.db, fmt.Sprintf(`SELECT ID, AllowableClass FROM ItemSparse WHERE ID IN (%s)`,
			joinIDs(slices.Sorted(maps.Keys(tier.Tokens)))),
			func(rows *sql.Rows) ([2]int32, error) {
				var token [2]int32
				return token, rows.Scan(&token[0], &token[1])
			})
		if err != nil {
			return nil, fmt.Errorf("loading the tier tokens: %w", err)
		}
		classes := make(map[int32]int32, len(tokens))
		for _, token := range tokens {
			classes[token[0]] = token[1]
		}
		setPieces, err := LoadRows(dbHelper.db, fmt.Sprintf(`
			SELECT s.ID, s.AllowableClass, s.InventoryType, ItemSet.ID
			FROM ItemSet, json_each(ItemSet.ItemID) piece
			JOIN ItemSparse s ON s.ID = piece.value
			WHERE ItemSet.ID IN (%s)`, joinIDs(tier.Sets)),
			func(rows *sql.Rows) (tierSetPiece, error) {
				var piece tierSetPiece
				return piece, rows.Scan(&piece.id, &piece.allowableClass, &piece.inventoryType, &piece.itemSet)
			})
		if err != nil {
			return nil, fmt.Errorf("loading the tier sets: %w", err)
		}
		bought, err := tierTokenPieces(tier.Tokens, classes, setPieces)
		if err != nil {
			return nil, err
		}
		maps.Copy(pieces, bought)
	}
	return pieces, nil
}

// A token buys each set piece in its slot whose classes its own cover, given each token's AllowableClass. Every token
// must buy a piece, every piece must have exactly one token, and no token buys two pieces of one set.
func tierTokenPieces(tokens map[int32]proto.ItemType, classes map[int32]int32, setPieces []tierSetPiece) (map[int32][]int32, error) {
	tokenIDs := slices.Sorted(maps.Keys(tokens))
	for _, id := range tokenIDs {
		if _, ok := classes[id]; !ok {
			return nil, fmt.Errorf("overrides.Tiers: the game files hold no item %d", id)
		}
	}
	pieces := map[int32][]int32{}
	type tokenSet struct{ token, set int32 }
	bought := map[tokenSet]int32{}
	for _, piece := range setPieces {
		var buyers []int32
		for _, id := range tokenIDs {
			if dbc.MapInventoryTypeToItemType[int(piece.inventoryType)] == tokens[id] && piece.allowableClass&^classes[id] == 0 {
				buyers = append(buyers, id)
			}
		}
		if len(buyers) != 1 {
			return nil, fmt.Errorf("overrides.Tiers: set %d piece %d is bought by tokens %v, want one", piece.itemSet, piece.id, buyers)
		}
		if other, ok := bought[tokenSet{buyers[0], piece.itemSet}]; ok {
			return nil, fmt.Errorf("overrides.Tiers: token %d buys pieces %d and %d of set %d", buyers[0], other, piece.id, piece.itemSet)
		}
		bought[tokenSet{buyers[0], piece.itemSet}] = piece.id
		pieces[buyers[0]] = append(pieces[buyers[0]], piece.id)
	}
	for _, id := range tokenIDs {
		if len(pieces[id]) == 0 {
			return nil, fmt.Errorf("overrides.Tiers: token %d buys no piece of its tier's sets", id)
		}
		slices.Sort(pieces[id])
	}
	return pieces, nil
}

// Gives each piece the drops AtlasLoot lists for its token, which is no item of the database itself. A token AtlasLoot
// lists no drop for stops the run, and so does a piece the database lacks.
func AddTierTokenDrops(db, atlas *WowDatabase, tokenPieces map[int32][]int32) error {
	for token, pieces := range tokenPieces {
		var drops []*proto.UIItemSource
		for _, source := range atlas.Items[token].GetSources() {
			if source.GetDrop() != nil {
				drops = append(drops, source)
			}
		}
		if len(drops) == 0 {
			return fmt.Errorf("overrides.Tiers: AtlasLoot lists no drop for token %d", token)
		}
		for _, id := range pieces {
			item, ok := db.Items[id]
			if !ok {
				return fmt.Errorf("overrides.Tiers: the database holds no item %d, which token %d buys", id, token)
			}
			item.Sources = append(slices.Clip(item.Sources), drops...)
		}
	}
	return nil
}
