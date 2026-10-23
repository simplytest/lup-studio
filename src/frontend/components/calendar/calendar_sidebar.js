/**
 * calendar_sidebar.js
 * Controller für die linke Ressourcen-Seitenleiste des Kalenders.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 * Sämtliches HTML liegt in ./calendar_sidebar.template.js
 */

import { renderCalendarSidebarTemplate } from './calendar_sidebar.template.js';

export class CalendarSidebar {
  constructor(options = {}) {
    this.container = null;
    this.onSelectResource = options.onSelectResource || null;
    this.onAddSut = options.onAddSut || null;
    this.onRefresh = options.onRefresh || null;

    // State
    this.suts = [];
    this.agents = [];
    this.persons = [];
    this.selectedFilter = 'all'; // 'all' | 'sut' | 'agent' | 'person'
    this.selectedResourceId = null;
    this.selectedResourceType = null;
    this.collapsedSections = {
      suts: false,
      agents: false,
      persons: false
    };
    this.width = 270;
  }

  mount(container) {
    this.container = container;
    this.render();
  }

  setResources({ suts = [], agents = [], persons = [] }) {
    this.suts = suts;
    this.agents = agents;
    this.persons = persons;
    this.render();
  }

  render() {
    if (!this.container) return;

    // Filter suts, agents, persons based on selectedFilter
    const filteredSuts = (this.selectedFilter === 'all' || this.selectedFilter === 'sut') ? this.suts : [];
    const filteredAgents = (this.selectedFilter === 'all' || this.selectedFilter === 'agent') ? this.agents : [];
    const filteredPersons = (this.selectedFilter === 'all' || this.selectedFilter === 'person') ? this.persons : [];

    this.container.innerHTML = renderCalendarSidebarTemplate({
      suts: filteredSuts,
      agents: filteredAgents,
      persons: filteredPersons,
      selectedFilter: this.selectedFilter,
      selectedResourceId: this.selectedResourceId,
      collapsedSections: this.collapsedSections,
      width: this.width
    });

    this.bindEvents();
    if (window.lucide) window.lucide.createIcons();
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Splitter Dragging
    const splitter = this.container.querySelector('#calendar-sidebar-splitter');
    const wrap = this.container.querySelector('#calendar-sidebar-wrap');
    if (splitter && wrap) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.width;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = e.clientX - startX;
        const newWidth = Math.max(200, Math.min(500, startWidth + delta));
        this.width = newWidth;
        wrap.style.width = `${newWidth}px`;
      };

      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        splitter.classList.remove('tone-info-solid');
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.onmousedown = (e) => {
        e.preventDefault();
        isDragging = true;
        startX = e.clientX;
        startWidth = this.width;
        splitter.classList.add('tone-info-solid');
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      };
    }

    // 2. Filter buttons
    this.container.querySelectorAll('[data-filter-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-filter-type');
        this.selectedFilter = type;
        this.render();
      });
    });

    // 3. Section collapse toggles
    this.container.querySelectorAll('[data-toggle-res-sec]').forEach(header => {
      header.addEventListener('click', (e) => {
        if (e.target.closest('#btn-quick-add-sut')) return;
        const sec = header.getAttribute('data-toggle-res-sec');
        if (sec && this.collapsedSections.hasOwnProperty(sec)) {
          this.collapsedSections[sec] = !this.collapsedSections[sec];
          this.render();
        }
      });
    });

    // 4. Resource item click
    this.container.querySelectorAll('[data-res-type]').forEach(item => {
      item.addEventListener('click', () => {
        const type = item.getAttribute('data-res-type');
        const id = item.getAttribute('data-res-id');
        this.selectedResourceType = type;
        this.selectedResourceId = id;

        // Visual selection update
        this.container.querySelectorAll('[data-res-type]').forEach(el => {
          el.classList.remove('tone-info-bg-strong', 'border-l-2', 'tone-info-bd', 'tone-accent-bg-strong', 'tone-accent-bd', 'tone-warning-bg-strong', 'tone-warning-bd');
        });
        if (type === 'sut') item.classList.add('tone-info-bg-strong', 'border-l-2', 'tone-info-bd');
        if (type === 'agent') item.classList.add('tone-accent-bg-strong', 'border-l-2', 'tone-accent-bd');
        if (type === 'person') item.classList.add('tone-warning-bg-strong', 'border-l-2', 'tone-warning-bd');

        let resObj = null;
        if (type === 'sut') resObj = this.suts.find(s => String(s.id) === String(id));
        else if (type === 'agent') resObj = this.agents.find(a => String(a.id) === String(id));
        else if (type === 'person') resObj = this.persons.find(p => String(p.id) === String(id));

        if (this.onSelectResource) {
          this.onSelectResource(type, id, resObj);
        }
      });
    });

    // 5. Add SUT buttons
    const addSutBtns = [
      this.container.querySelector('#btn-sidebar-add-sut'),
      this.container.querySelector('#btn-quick-add-sut'),
      this.container.querySelector('#btn-create-first-sut')
    ];
    addSutBtns.forEach(btn => {
      if (btn) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.onAddSut) this.onAddSut();
        });
      }
    });

    // 6. Refresh button
    const refreshBtn = this.container.querySelector('#btn-sidebar-refresh-calendar');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        if (this.onRefresh) this.onRefresh();
      });
    }
  }
}
