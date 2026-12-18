"""Lightweight local Sphinx extension providing the `.. mermaid::` directive."""

import html
from docutils import nodes
from docutils.parsers.rst import Directive


class MermaidNode(nodes.General, nodes.Element):
    """Docutils node representing a Mermaid diagram block."""


class MermaidDirective(Directive):
    """Render a Mermaid diagram block inside Sphinx HTML output."""

    has_content = True

    def run(self):
        code = "\n".join(self.content).strip()
        node = MermaidNode()
        node["code"] = code
        return [node]


def visit_mermaid_html(self, node):
    escaped = html.escape(node["code"], quote=False)
    self.body.append(f'<div class="mermaid-diagram"><pre class="mermaid">\n{escaped}\n</pre></div>\n')


def depart_mermaid_html(self, node):
    pass


def setup(app):
    app.add_node(MermaidNode, html=(visit_mermaid_html, depart_mermaid_html))
    app.add_directive("mermaid", MermaidDirective)
    return {"version": "1.0.0", "parallel_read_safe": True, "parallel_write_safe": True}
