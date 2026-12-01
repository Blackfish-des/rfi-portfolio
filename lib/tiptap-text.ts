// Turns a saved TipTap document into plain-text blocks for read-only views.

type Node = { type?: string; text?: string; content?: Node[] };

function inline(node: Node): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "image") return "[image]";
  return (node.content ?? []).map(inline).join("");
}

export function tiptapToBlocks(doc: unknown): string[] {
  const blocks: string[] = [];
  const walk = (node: Node, prefix = "") => {
    switch (node.type) {
      case "doc":
      case "bulletList":
      case "orderedList":
      case "blockquote":
        (node.content ?? []).forEach((c) => walk(c, node.type === "bulletList" || node.type === "orderedList" ? "• " : prefix));
        return;
      case "listItem":
        (node.content ?? []).forEach((c) => walk(c, prefix));
        return;
      default: {
        const text = inline(node).trim();
        if (text) blocks.push(prefix + text);
      }
    }
  };
  if (doc && typeof doc === "object") walk(doc as Node);
  return blocks;
}
