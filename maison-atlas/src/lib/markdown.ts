import "server-only";
import { marked } from "marked";
import sanitize from "sanitize-html";
/** Markdown → HTML assaini : même un compte de l'équipe compromis ne peut pas injecter de script. */
export const markdown = (md: string) => sanitize(marked.parse(md, { async: false, gfm: true, breaks: false }), {
  allowedTags: ["p", "h2", "h3", "h4", "strong", "em", "a", "ul", "ol", "li", "blockquote", "img", "hr", "br", "table", "thead", "tbody", "tr", "th", "td", "span"],
  allowedAttributes: { a: ["href", "title"], img: ["src", "alt"], span: ["class"] }, allowedClasses: { span: ["missing"] },
  allowedSchemes: ["https", "mailto", "tel"], allowProtocolRelative: false,
});
