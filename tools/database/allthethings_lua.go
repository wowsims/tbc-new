package database

import (
	"fmt"
	"slices"
	"strings"
)

type luaKind int

const (
	luaOther luaKind = iota // An expression with no value here: arithmetic, a function, a table index.
	luaNumber
	luaString
	luaName
	luaCall
	luaTable
)

// One Lua expression of an AllTheThings file.
type luaValue struct {
	kind   luaKind
	text   string              // A number's digits, a string's contents, a name, or a call's function.
	list   []luaValue          // A call's arguments, or a table's values without a name.
	fields map[string]luaValue // A table's named values, a number's as its digits.
}

type luaToken struct {
	kind luaKind // luaOther for punctuation.
	text string
	line int
}

// The value of each assignment to a name, as in "categories.PVP={...}" and "local ObjectNames = {...}". One inside a
// function counts, since AllTheThings sets a category in the function that builds it. The function ends the last
// category, and what a value holds itself is not read again.
func parseLuaAssignments(src string) (map[string]luaValue, error) {
	tokens, err := scanLua(src)
	if err != nil {
		return nil, err
	}
	p := &luaTokenParser{tokens: tokens}
	values := map[string]luaValue{}
	for p.pos < len(p.tokens) {
		token := p.next()
		if token.kind != luaName || !p.accept("=") {
			continue
		}
		value, err := p.value()
		if err != nil {
			return nil, err
		}
		values[token.text] = value
	}
	return values, nil
}

func scanLua(src string) ([]luaToken, error) {
	var tokens []luaToken
	line := 1
	for i := 0; i < len(src); {
		start := i
		c := src[i]
		add := func(kind luaKind, text string) { tokens = append(tokens, luaToken{kind: kind, text: text, line: line}) }
		switch {
		case strings.IndexByte(" \t\r\n", c) >= 0:
			i++
		case strings.HasPrefix(src[i:], "--"):
			if _, end, ok := luaLongString(src, i+2); ok {
				if end < 0 {
					return nil, fmt.Errorf("line %d: unclosed comment", line)
				}
				i = end
				break
			}
			end := strings.IndexByte(src[i:], '\n')
			if end < 0 {
				end = len(src) - i
			}
			i += end
		case c == '"' || c == '\'':
			for i++; i < len(src) && src[i] != c; i++ {
				if src[i] == '\\' {
					i++
				}
			}
			if i >= len(src) {
				return nil, fmt.Errorf("line %d: unclosed string", line)
			}
			i++
			add(luaString, src[start+1:i-1])
		case luaDigit(c):
			for i < len(src) && (luaLetter(src[i]) || luaDigit(src[i]) || src[i] == '.') {
				i++
			}
			add(luaNumber, src[start:i])
		case luaLetter(c):
			for i < len(src) && (luaLetter(src[i]) || luaDigit(src[i]) || src[i] == '.' && i+1 < len(src) && luaLetter(src[i+1])) {
				i++
			}
			add(luaName, src[start:i])
		default:
			if body, end, ok := luaLongString(src, i); ok {
				if end < 0 {
					return nil, fmt.Errorf("line %d: unclosed string", line)
				}
				add(luaString, body)
				i = end
				break
			}
			i++
			add(luaOther, src[start:i])
		}
		line += strings.Count(src[start:i], "\n")
	}
	return tokens, nil
}

func luaDigit(c byte) bool  { return c >= '0' && c <= '9' }
func luaLetter(c byte) bool { return c == '_' || c|0x20 >= 'a' && c|0x20 <= 'z' }

// The [[ ]] or [=[ ]=] string that opens at i, with the index behind it, or -1 when it never closes.
func luaLongString(src string, i int) (string, int, bool) {
	if i >= len(src) || src[i] != '[' {
		return "", 0, false
	}
	open := i + 1
	for open < len(src) && src[open] == '=' {
		open++
	}
	if open >= len(src) || src[open] != '[' {
		return "", 0, false
	}
	closing := "]" + src[i+1:open] + "]"
	end := strings.Index(src[open+1:], closing)
	if end < 0 {
		return "", -1, true
	}
	return src[open+1 : open+1+end], open + 1 + end + len(closing), true
}

type luaTokenParser struct {
	tokens []luaToken
	pos    int
}

// The words an "end" closes. A for or while loop's is its do.
var luaBlockStart = map[string]bool{"function": true, "if": true, "do": true}

// The next token, an empty one at the end of the file.
func (p *luaTokenParser) next() luaToken {
	if p.pos >= len(p.tokens) {
		return luaToken{}
	}
	p.pos++
	return p.tokens[p.pos-1]
}

func (p *luaTokenParser) peek(punctuation string) bool {
	pos := p.pos
	token := p.next()
	p.pos = pos
	return token.kind == luaOther && token.text == punctuation
}

// Takes the next token when it is this punctuation.
func (p *luaTokenParser) accept(punctuation string) bool {
	if !p.peek(punctuation) {
		return false
	}
	p.next()
	return true
}

// Moves behind the "end" of the block whose first word was just read.
func (p *luaTokenParser) skipBlock() {
	for depth := 1; depth > 0 && p.pos < len(p.tokens); {
		if token := p.next(); token.kind == luaName && luaBlockStart[token.text] {
			depth++
		} else if token.kind == luaName && token.text == "end" {
			depth--
		}
	}
}

func (p *luaTokenParser) errorf(format string, args ...any) error {
	line := 0
	if p.pos > 0 && p.pos <= len(p.tokens) {
		line = p.tokens[p.pos-1].line
	}
	return fmt.Errorf("line %d: %s", line, fmt.Sprintf(format, args...))
}

func (p *luaTokenParser) value() (luaValue, error) {
	token := p.next()
	switch {
	case token.kind == luaName && luaBlockStart[token.text]:
		p.skipBlock()
		return luaValue{}, nil
	case token.kind == luaName && p.accept("("):
		value := luaValue{kind: luaCall, text: token.text}
		for !p.accept(")") {
			arg, err := p.operand()
			if err != nil {
				return value, err
			}
			value.list = append(value.list, arg)
			if !p.accept(",") && !p.peek(")") {
				return value, p.errorf("expected , or ) in %s", token.text)
			}
		}
		return value, nil
	case token.kind != luaOther:
		return luaValue{kind: token.kind, text: token.text}, nil
	case token.text == "{":
		return p.table()
	case token.text == "(":
		value, err := p.operand()
		if err != nil {
			return value, err
		}
		if !p.accept(")") {
			return value, p.errorf("expected )")
		}
		return value, nil
	case token.text == "":
		return luaValue{}, p.errorf("unexpected end of file")
	case token.text == "-" && p.pos < len(p.tokens) && p.tokens[p.pos].kind == luaNumber:
		return luaValue{kind: luaNumber, text: "-" + p.next().text}, nil
	}
	return luaValue{}, nil // An operator before a value: a minus sign or #.
}

// A value up to the comma, semicolon or closing bracket behind it. One with an operator has no value here.
func (p *luaTokenParser) operand() (luaValue, error) {
	value, err := p.value()
	for err == nil && !slices.ContainsFunc([]string{",", ";", ")", "}", "]"}, p.peek) {
		if p.accept("[") {
			if _, err = p.operand(); err == nil && !p.accept("]") {
				err = p.errorf("expected ]")
			}
		} else {
			_, err = p.value()
		}
		value = luaValue{}
	}
	return value, err
}

func (p *luaTokenParser) table() (luaValue, error) {
	table := luaValue{kind: luaTable, fields: map[string]luaValue{}}
	for !p.accept("}") {
		start := p.pos
		key := p.next()
		if key.kind == luaOther && key.text == "[" {
			index, err := p.operand()
			if err != nil {
				return table, err
			}
			if !p.accept("]") {
				return table, p.errorf("expected ]")
			}
			key = luaToken{kind: luaName, text: index.text}
		}
		named := key.kind == luaName && p.accept("=") && !p.peek("=") // Two are a comparison.
		if !named {
			p.pos = start
		}
		value, err := p.operand()
		if err != nil {
			return table, err
		}
		if named {
			table.fields[key.text] = value
		} else {
			table.list = append(table.list, value)
		}
		if !p.accept(",") && !p.accept(";") && !p.peek("}") {
			return table, p.errorf("expected , or }")
		}
	}
	return table, nil
}
