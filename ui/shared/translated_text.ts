// A browser's page translation puts an element with the translated text in the place of a text node: Chrome a <font>,
// Yandex a <ya-tr-span>. React keeps the node: moving or removing it throws, which unmounts the page, and a new value
// never shows. So the node goes back in that element's place before React moves or removes it and once React changes its
// text, and the browser translates it again.
const TRANSLATIONS = ['FONT', 'YA-TR-SPAN'];
const translations = new WeakMap<Node, ChildNode[]>();

const restore = (node: Node | null) => {
	const parts = node && translations.get(node);
	if (!parts) return;
	translations.delete(node);
	parts[0].replaceWith(node);
	for (const part of parts.slice(1)) part.remove();
};

const textChanges = new MutationObserver(records => records.forEach(({ target }) => restore(target)));

new MutationObserver(records => {
	// Yandex first puts one or more plain new texts in the place of a text, then its element in the place of each of those.
	const cuts = new Map<Node, { text: Node; parts: ChildNode[] }>();
	for (const { addedNodes, removedNodes, previousSibling } of records) {
		const parts = [...addedNodes] as ChildNode[];
		const translation = parts[0] ?? previousSibling;
		const isTranslation = TRANSLATIONS.includes(translation?.nodeName ?? '');
		for (const node of removedNodes) {
			if (node.nodeType !== Node.TEXT_NODE) continue;
			if (!isTranslation) {
				for (const part of parts) cuts.set(part, { text: node, parts });
				continue;
			}
			// A text React moves away from behind a translation is also removed, and that translation is its neighbour's.
			if (node.parentNode && !translation.contains(node)) continue;
			const { text, parts: shown } = cuts.get(node) ?? { text: node, parts: [node as ChildNode] };
			shown[shown.indexOf(node as ChildNode)] = translation;
			translations.set(text, shown);
			textChanges.observe(text, { characterData: true });
		}
	}
}).observe(document, { childList: true, subtree: true });

// Another translator takes nodes out in a way the observer above does not know: Safari puts a plain new text in the place
// of each one. Only a translator or an extension takes a text out. An element can be lost through a mistake of ours, so
// that throws as it should, unless a translation is on the page.
const isLost = (node: Node, parent: Node) => node.parentNode !== parent && (node.nodeType === Node.TEXT_NODE || !!document.querySelector(TRANSLATIONS.join()));

const { appendChild, insertBefore, removeChild } = Node.prototype;

Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
	restore(node);
	return appendChild.call(this, node) as T;
};

Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
	// A translator that undoes its work puts the text in front of its translation.
	if (translations.get(node)?.[0] !== before) restore(node);
	restore(before);
	return insertBefore.call(this, node, before && isLost(before, this) ? null : before) as T;
};

Node.prototype.removeChild = function <T extends Node>(this: Node, node: T): T {
	restore(node);
	if (!isLost(node, this)) return removeChild.call(this, node) as T;
	if (node.parentNode) removeChild.call(node.parentNode, node);
	return node;
};
