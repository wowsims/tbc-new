package siml

import (
	"maps"
	"slices"
	"strings"
	"unicode"

	"github.com/wowsims/tbc/sim/core/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
)

// format (SPEC.md §12.1, §10): every statement of a file re-printed from its typed value, with the comments, notes
// and single blank lines of the source kept. A file with errors is not formatted. The use lines are followed when
// format can read files, for the defs and variables a used file declares, and only this file's text is printed.

// Re-prints src, the text of the file at path, in canonical form, its names read and written with names, and the
// files its use lines name read through open. With a nil open, it reads the file alone. The error is Diagnostics
// when the file has an error.
func Format(path string, src []byte, names *Names, open Opener) ([]byte, error) {
	ix, err := loadIndex()
	if err != nil {
		return nil, err
	}
	var u *uses
	if open != nil {
		// The read and each round of the printer's read-back take the same used files: read each once.
		texts, read := map[string][]byte{}, open
		open = func(p string) ([]byte, error) {
			if text, ok := texts[p]; ok {
				return text, nil
			}
			text, err := read(p)
			if err == nil {
				texts[p] = text
			}
			return text, err
		}
		self := resolveUse("", path)
		u = &uses{path: self, open: open, chain: []string{self}}
	}
	f := readFile(ix, names, sourceText(src), kindOf(path), u)
	if hasError(f.diags) {
		return nil, f.tree.lines.diagnostics(path, f.diags)
	}
	return []byte(f.format(u)), nil
}

// The block a statement belongs to: the top-level lines, the statements under no header, or a section.
type block struct {
	top     bool
	section *section
}

func (f *typedFile) format(u *uses) string {
	ix := f.typer.ix
	tree := f.tree
	declarations := append(declaredNames(f.declarations), f.usedDeclared...)
	p := &printer{ix: ix, names: f.typer.names, class: f.typer.class, declarations: declarations, calls: map[*proto.APLValue]string{}, uses: u}
	for v, c := range f.typer.defs.values {
		p.calls[v] = nodeText(c, tree.lines.src)
	}
	sectionOf := map[stmt]*section{}
	for _, s := range tree.sections {
		if s.header != nil {
			sectionOf[s.header] = s
		}
		for _, b := range s.body {
			sectionOf[b] = s
		}
	}
	entries, sectionFields := f.joinedMaxes()
	var implied *section
	if f.kind.Section != "" {
		implied = tree.sections[0]
	}
	// The implied section's header is left out, as print leaves it out, unless another header comes before it. The
	// lines below one that stays are indented as in any section.
	headed, keepImplied := false, false
	var items []*item

	// The comment and blank lines above a statement, a run of blank lines as one: none before the file's first line
	// or a section's first body line, and exactly one before the first line of a block.
	leading := func(triv []trivia, indent int, startsBlock, startsSection bool) {
		var lines []*trivia // A nil line is a blank one.
		for i := range triv {
			switch t := &triv[i]; {
			case t.kind == triviaComment:
				lines = append(lines, t)
			case t.kind == triviaBlank && (len(lines) == 0 || lines[len(lines)-1] != nil):
				lines = append(lines, nil)
			}
		}
		blankFirst := len(lines) > 0 && lines[0] == nil
		if blankFirst {
			lines = lines[1:]
		}
		// A line whose writes all joined another line prints nothing, so its blank line and the next one's meet.
		blank := func() {
			if n := len(items); n == 0 || !items[n-1].blank {
				items = append(items, blankLine())
			}
		}
		if startsBlock || blankFirst && !startsSection && len(items) > 0 {
			blank()
		}
		for _, l := range lines {
			if l == nil {
				blank()
			} else {
				items = append(items, commentLine(*l, indent))
			}
		}
	}

	var current block
	var previous stmt
	carried := "" // A header's trailing comment, which goes to the body line written after it.
	var header *item
	for _, s := range tree.inFileOrder() {
		section := sectionOf[s]
		group := block{section: section}
		switch s.(type) {
		case *versionStmt, *specStmt, *talentsStmt, *useStmt:
			group = block{top: true}
		}
		_, isHeader := s.(*headerStmt)
		if isHeader {
			if section == implied {
				keepImplied = headed
			}
			headed = true
		}
		indent := 0
		if section != nil && !isHeader && (section != implied || keepImplied) {
			indent = indentWidth
		}
		// A when block's body goes 2 deeper than its when line.
		var in *whenStmt
		switch s := s.(type) {
		case *rowStmt:
			in = s.when
		case *whenStmt:
			in = s.parent
		}
		indent += indentWidth * len(whenChain(in))
		startsBlock := previous != nil && group != current
		prev, afterHeader := previous.(*headerStmt)
		// A section's first body line, or the first after body lines that printed nothing: a max that joined its
		// duration's line.
		startsSection := sectionOf[previous] == section && (afterHeader || header != nil && items[len(items)-1] == header)
		var onHeader *item
		if afterHeader && prev.body == s {
			onHeader = header
		}
		current, previous = group, s
		b := s.base()
		leading(b.leading, indent, startsBlock, startsSection)
		// One comment on a statement's last line stays at the end of its last line. Any other inner comment is
		// written above it.
		trailing, above := innerComments(b.inner, tree.lines.line(b.end))
		for _, c := range above {
			items = append(items, commentLine(c, indent))
		}
		if trailing == "" {
			trailing = carried
		}
		carried = ""
		if isHeader && s.(*headerStmt).body != nil {
			carried, trailing = trailing, ""
		}
		line := func(text string) *item {
			if trailing != "" {
				text += " " + trailing
			}
			return &item{line: text}
		}
		add := func(st *printedStmt) {
			st.trailing = trailing
			items = append(items, &item{stmt: st})
		}
		sc := scopeOf(section)
		switch s := s.(type) {
		case *versionStmt:
			items = append(items, line("siml 1"))
		case *specStmt:
			items = append(items, line("spec "+s.spec.text))
		case *talentsStmt:
			items = append(items, line("talents "+jsonString(s.talents.value)))
		case *useStmt:
			binds := make([]useBind, len(s.with))
			for i, w := range s.with {
				binds[i] = useBind{name: w.variable.name, braced: w.variable.braced, value: f.withs[s][i]}
			}
			add(p.use(s.path.value, binds, indent))
		case *headerStmt:
			if section == implied && !keepImplied {
				// The comment of a header left out with no body line on it goes on a line of its own.
				header = nil
				if trailing != "" {
					items = append(items, &item{line: trailing})
				}
				break
			}
			text := s.name.text + ":"
			if s.group != nil {
				text = groupKey(s.group.value) + ":"
			}
			header = line(text)
			items = append(items, header)
		case *varStmt:
			add(p.variable(f.written[s], sc, indent))
		case *rowStmt:
			item := f.written[s]
			if s.when == nil || rawRow(s) != nil || !item.IsValid() {
				add(p.row(item, section.name == sectionPrepull, sc, indent))
				break
			}
			row := item.Interface().(*proto.APLListItem)
			own := &proto.APLListItem{Hide: s.hide, Notes: row.Notes, Action: &proto.APLAction{Action: row.Action.Action, Condition: ownCondition(s, row.Action.Condition)}}
			add(p.blockRow(own, item, len(conjuncts(s.action.condition)) == 1, sc, indent))
		case *whenStmt:
			add(p.whenLine(f.whens[s].ProtoReflect(), len(conjuncts(s.condition)) > 1, s.hide, sc, indent))
		case *defStmt:
			add(defLine(s, tree.lines.src, indent))
		case *slotRowStmt:
			w := f.entries[s][0]
			slot := shortName(slotEnum, int32(w.index))
			enchant := ""
			if s.enchant != nil {
				enchant = s.enchant.text
			}
			add(p.slotRow(slot, w.value.Message(), w.placed, w.index, indent, enchant))
		default:
			if !isEntry(s) || section == nil {
				break
			}
			stmts := p.entries(foldMaxes(statementWrites(entries[s]), sectionFields[section]), indent)
			if len(stmts) > 0 {
				stmts[len(stmts)-1].trailing = trailing
			} else if trailing != "" {
				// A line whose writes all joined another line keeps its comment on a line of its own.
				items = append(items, &item{line: strings.Repeat(" ", indent) + trailing})
			}
			// A section's one entry stays on its header line when it is written there.
			if onHeader != nil && len(stmts) == 1 && len(section.body) == 1 {
				onHeader.join = true
			}
			for _, st := range stmts {
				items = append(items, &item{stmt: st})
			}
		}
	}
	blank := false
	for _, t := range tree.trailing {
		switch t.kind {
		case triviaBlank:
			blank = true
		case triviaComment:
			if blank {
				items = append(items, blankLine())
			}
			items = append(items, commentLine(t, 0))
			blank = false
		}
	}
	return verified(p, f.kind, items)
}

// `if c` for a condition written as one conjunct: an and in parentheses, which the join of a when block would take
// apart otherwise (SPEC.md §6.9).
func (p *printer) conjunctParts(c protoreflect.Message, sc scope) []text {
	if op, _, ok := p.infix(c, sc); ok && op == "and" {
		return []text{cat(word("if "), p.value(c, precAnd+1, sc))}
	}
	return p.conditionParts(c, sc)
}

// `when c:`, or `# when c:` for a hidden block. split writes c's and as the conjuncts it joins to its rows, and
// otherwise c is one conjunct, an and in parentheses (SPEC.md §6.9).
func (p *printer) whenLine(c protoreflect.Message, split, hide bool, sc scope, indent int) *printedStmt {
	parts := p.conditionParts(c, sc)
	if !split {
		parts = p.conjunctParts(c, sc)
	}
	lead := "when "
	if hide {
		lead = "# when "
	}
	parts[0] = cat(word(lead), parts[0][1:])
	parts[len(parts)-1] = cat(parts[len(parts)-1], word(":"))
	return &printedStmt{indent: indent, parts: parts}
}

// `def name(p, …) = value`, the value as it is written and broken as a var line's value is (SPEC.md §12.3).
func defLine(s *defStmt, src string, indent int) *printedStmt {
	head := "def " + s.name.text
	if len(s.params) > 0 {
		params := make([]string, len(s.params))
		for i, p := range s.params {
			params[i] = p.text
		}
		head += "(" + strings.Join(params, ", ") + ")"
	}
	parts := []text{word(head + " =")}
	l, ok := s.value.(*logicNode)
	if !ok {
		return &printedStmt{indent: indent, parts: append(parts, word(nodeText(s.value, src)))}
	}
	for i, o := range l.operands {
		t := nodeText(o, src)
		if i > 0 {
			t = l.op + " " + t
		}
		parts = append(parts, word(t))
	}
	return &printedStmt{indent: indent, parts: parts}
}

// What each entry line writes and the fields of each section. A duration's max (SPEC.md §5.2) is moved from a line of
// its own to its duration's line, which prints it as the second value.
func (f *typedFile) joinedMaxes() (map[stmt][]entryWrite, map[*section][]*placed) {
	ix := f.typer.ix
	entries := maps.Clone(f.entries)
	sectionFields := map[*section][]*placed{}
	for _, sec := range f.tree.sections {
		def := ix.sections[sec.name]
		if def == nil {
			continue
		}
		fields := ix.sectionFields(def, f.spec)
		sectionFields[sec] = fields
		lineOf := map[string]stmt{} // The line that writes each field, by its path.
		for _, b := range sec.body {
			for _, e := range entries[b] {
				lineOf[e.placed.path] = b
			}
		}
		for _, b := range sec.body {
			var kept []entryWrite
			for _, e := range entries[b] {
				if min := minField(e.placed, fields); min != nil {
					if to, ok := lineOf[min.path]; ok && to != b {
						entries[to] = append(slices.Clone(entries[to]), e)
						continue
					}
				}
				kept = append(kept, e)
			}
			entries[b] = kept
		}
	}
	return entries, sectionFields
}

// The writes of an entry line: the values one line gives a list, together.
func statementWrites(values []entryWrite) []write {
	var out []write
	for _, e := range values {
		v := e.value
		if e.index < 0 && isDefault(e.placed.desc, v) {
			v = protoreflect.Value{}
		}
		if n := len(out); n > 0 && out[n-1].placed == e.placed && e.placed.isList() && e.placed.Printed != "message" {
			out[n-1].values = append(out[n-1].values, v)
			out[n-1].indices = append(out[n-1].indices, e.index)
			continue
		}
		out = append(out, write{placed: e.placed, values: []protoreflect.Value{v}, indices: []int{e.index}})
	}
	return out
}

func commentLine(c trivia, indent int) *item {
	return &item{line: strings.Repeat(" ", indent) + trailingText(c)}
}

func trailingText(c trivia) string { return "//" + strings.TrimRightFunc(c.text, isJSSpace) }

// Whether ECMAScript's trimEnd removes r: its white space and line terminators.
func isJSSpace(r rune) bool {
	switch r {
	case '\t', '\v', '\f', ' ', '\u00a0', '\ufeff', '\n', '\r', '\u2028', '\u2029':
		return true
	}
	return unicode.Is(unicode.Zs, r)
}

// A row of when blocks: own writes the conjuncts it adds to theirs (SPEC.md §6.9), and reads back as full, the row
// it is joined into. oneConjunct says own's condition is a single conjunct, written without brackets.
func (p *printer) blockRow(own *proto.APLListItem, full protoreflect.Message, oneConjunct bool, sc scope, indent int) *printedStmt {
	st := p.row(own.ProtoReflect(), false, sc, indent)
	if c := own.GetAction().GetCondition(); c != nil && oneConjunct && len(st.parts) > 1 {
		st.parts = append(st.parts[:1], p.conjunctParts(c.ProtoReflect(), sc)...)
	}
	st.expect = p.row(full, false, sc, indent).expect
	return st
}

// A statement's inner comments (SPEC.md §10): the one on its last line as trailing text, and the others, to go above
// it.
func innerComments(inner []trivia, last int) (trailing string, above []trivia) {
	comments := slices.DeleteFunc(slices.Clone(inner), func(t trivia) bool { return t.kind != triviaComment })
	if n := len(comments); n > 0 && comments[n-1].line == last {
		return trailingText(comments[n-1]), comments[:n-1]
	}
	return "", comments
}

// Printed lines as splice lines, from no line of the text.
func newSpliceLines(texts []string) []spliceLine {
	out := make([]spliceLine, len(texts))
	for i, t := range texts {
		out[i] = spliceLine{text: t, from: -1}
	}
	return out
}
