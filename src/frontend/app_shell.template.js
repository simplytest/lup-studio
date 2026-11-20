/**
 * app_shell.template.js
 * Reines HTML-Template für die Sidebar-Wrapper-Container der App-Shell
 * (Explorer, Search, Git, Backlog, Cluster, Datapools, Controller, Settings, Calendar).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion, keine DOM-Zugriffe, keine Event-Listener.
 */

export function renderAppSidebarTemplate() {
  return `
      <div id="explorer-sidebar-view" class="h-full"></div>
      <div id="search-sidebar-view" class="h-full hidden"></div>
      <div id="stand-sidebar-view" class="h-full hidden"></div>
      <div id="git-sidebar-view" class="h-full hidden"></div>
      <div id="backlog-sidebar-view" class="h-full hidden"></div>
      <div id="cluster-sidebar-view" class="h-full hidden"></div>
      <div id="datapools-sidebar-view" class="h-full hidden"></div>
      <div id="controller-sidebar-view" class="h-full hidden"></div>
      <div id="settings-sidebar-view" class="h-full hidden"></div>
      <div id="calendar-sidebar-view" class="h-full hidden"></div>
    `;
}
