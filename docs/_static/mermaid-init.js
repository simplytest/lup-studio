document.addEventListener("DOMContentLoaded", function () {
  if (typeof mermaid !== "undefined") {
    mermaid.initialize({
      startOnLoad: true,
      theme: "default",
      securityLevel: "strict",
      flowchart: { useMaxWidth: true, htmlLabels: true, curve: "basis" }
    });
  }
});
