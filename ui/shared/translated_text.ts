// A browser's page translation puts a <font> with the translated text in front of a text node and takes the node out.
// React keeps the node: moving or removing it throws, which unmounts the page, and a new value never shows. So the node
// goes back in its <font>'s place before React moves or removes it and once React changes its text, and the browser
// translates it again.
const translations = new WeakMap<Node, ChildNode>();

const restore = (node: Node | null) => {
	const translation = node && translations.get(node);
	if (!translation) return;
	translations.delete(node);
	translation.replaceWith(node);
};

const textChanges = new MutationObserver(records => records.forEach(({ target }) => restore(target)));

new MutationObserver(records => {
	for (const { addedNodes, removedNodes, previousSibling } of records) {
		const translation = addedNodes[0] ?? previousSibling;
		if (translation?.nodeName !== 'FONT') continue;
		for (const node of removedNodes) {
			// A text React moves away from behind a <font> is also removed, and that <font> is its neighbour's.
			const moved = node.parentNode && !translation.contains(node);
			if (node.nodeType !== Node.TEXT_NODE || moved) continue;
			translations.set(node, translation as ChildNode);
			textChanges.observe(node, { characterData: true });
		}
	}
}).observe(document, { childList: true, subtree: true });

// Another translator can take a node out in a way the observer above does not know. Nothing here renders a <font>, so
// one on the page means a translator is at work. Elsewhere the call throws as it should.
const isLost = (node: Node, parent: Node) => node.parentNode !== parent && !!document.querySelector('font');

const { appendChild, insertBefore, removeChild } = Node.prototype;

Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
	restore(node);
	return appendChild.call(this, node) as T;
};

Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
	// A translator that undoes its work puts the text in front of its <font>.
	if (translations.get(node) !== before) restore(node);
	restore(before);
	return insertBefore.call(this, node, before && isLost(before, this) ? null : before) as T;
};

Node.prototype.removeChild = function <T extends Node>(this: Node, node: T): T {
	restore(node);
	if (!isLost(node, this)) return removeChild.call(this, node) as T;
	if (node.parentNode) removeChild.call(node.parentNode, node);
	return node;
};
