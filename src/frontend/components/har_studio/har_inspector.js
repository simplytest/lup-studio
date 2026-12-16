/**
 * Controller for the HAR Studio request detail inspector.
 * Re-exports pure template renderers for backwards compatibility and binds inspector DOM events.
 */

export {
  renderRequestInspector,
  renderInspectorTabContent,
  renderInspectorHeaders,
  renderInspectorPayload,
  renderInspectorResponse,
  renderInspectorCookies,
  renderInspectorParams,
  renderInspectorTimings
} from './har_inspector.template.js';

/**
 * Binds click handlers for inspector sub-tab switching and clipboard copy actions.
 */
export function bindInspectorEvents(view) {
  if (!view.container) return;

  view.container.querySelectorAll('[data-inspector-tab]').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => {
      view.inspectorTab = tabBtn.getAttribute('data-inspector-tab');
      view.render();
    });
  });

  const copyActions = [
    { selector: '#btn-copy-req-url', attr: 'data-url', message: 'URL in die Zwischenablage kopiert!' },
    { selector: '#btn-copy-payload', attr: 'data-content', message: 'Payload in die Zwischenablage kopiert!' },
    { selector: '#btn-copy-response', attr: 'data-content', message: 'Response Preview in die Zwischenablage kopiert!' }
  ];

  copyActions.forEach(({ selector, attr, message }) => {
    const btn = view.container.querySelector(selector);
    if (!btn) return;
    btn.addEventListener('click', () => {
      const text = btn.getAttribute(attr);
      navigator.clipboard.writeText(text);
      alert(message);
    });
  });
}
