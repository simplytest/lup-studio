# Configuration file for the Sphinx documentation builder.

import os
import sys

sys.path.insert(0, os.path.abspath(".."))
sys.path.insert(0, os.path.abspath("_ext"))

project = "luprunner"
copyright = "2026, luprunner Team"
author = "luprunner Team"
release = "2.0.0"

extensions = [
    "sphinx.ext.autodoc",
    "sphinx.ext.viewcode",
    "mermaid_ext",
]

templates_path = ["_templates"]
exclude_patterns = ["_build", "Thumbs.db", ".DS_Store"]

language = "de"

html_theme = "sphinx_rtd_theme"
html_static_path = ["_static"]
html_css_files = ["mermaid-custom.css"]
html_js_files = [
    ("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js", {"defer": "defer"}),
    "mermaid-init.js",
]
