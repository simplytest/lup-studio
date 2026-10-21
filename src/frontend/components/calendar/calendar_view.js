/**
 * calendar_view.js
 * Controller für die Kalender- und Reservierungsansicht.
 * Unterstützt Tag-, Arbeitswoche-, Monat- und Jahresansicht.
 * Verhindert Kollisionen von SUTs und Lasttest-Ressourcen.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { CalendarSidebar } from './calendar_sidebar.js';
import {
  renderCalendarViewTemplate,
  renderReservationModalTemplate,
  renderSutManagerModalTemplate,
  formatTimeLocal,
  escapeHtml
} from './calendar_view.template.js?v=20261020e';

export class CalendarView {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.notifications = options.notifications || null;
    this.currentUser = options.currentUser || null;

    // Subkomponente
    this.sidebar = new CalendarSidebar({
      onSelectResource: (type, id, resObj) => this.handleResourceSelect(type, id, resObj),
      onAddSut: () => this.openSutManagerModal(),
      onRefresh: () => this.loadAllData()
    });

    // State
    this.currentView = 'month'; // 'day' | 'workweek' | 'month' | 'year'
    this.currentDate = new Date();
    this.reservations = [];
    this.suts = [];
    this.agents = [];
    this.persons = [];

    this.selectedReservation = null;
    this.selectedFilterResource = null; // { type, id }
    this.inspectorOpen = true;
    this.inspectorWidth = 340;

    // Modals
    this.resModalState = null; // { isEdit, reservation, defaultDate, defaultSlot }
    this.sutModalOpen = false;
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;

    if (this.sidebarContainer) {
      this.sidebar.mount(this.sidebarContainer);
    }

    this.loadAllData();
  }

  destroy() {
    this.closeModals();
    if (this.mainContainer) this.mainContainer.innerHTML = '';
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  async loadAllData() {
    try {
      const [resResources, resReservations] = await Promise.all([
        fetch('/api/v1/resources'),
        fetch('/api/v1/reservations')
      ]);

      if (resResources.ok) {
        const data = await resResources.json();
        this.suts = data.suts || [];
        this.agents = data.agents || [];
        this.persons = data.persons || [];
        this.sidebar.setResources({
          suts: this.suts,
          agents: this.agents,
          persons: this.persons
        });
      }

      if (resReservations.ok) {
        this.reservations = await resReservations.json();
        // Falls eine Reservierung selektiert war, aktualisieren
        if (this.selectedReservation) {
          this.selectedReservation = this.reservations.find(r => r.id === this.selectedReservation.id) || null;
        }
      }

      this.render();
    } catch (err) {
      console.error('[CalendarView] Fehler beim Laden der Daten:', err);
      if (this.notifications) {
        this.notifications.show('Fehler beim Laden des Reservierungskalenders', 'error');
      }
    }
  }

  handleResourceSelect(type, id, resObj) {
    this.selectedFilterResource = id ? { type, id } : null;
    this.render();
  }

  getFilteredReservations() {
    if (!this.selectedFilterResource) return this.reservations;
    const { type, id } = this.selectedFilterResource;
    return this.reservations.filter(r => {
      if (type === 'sut') {
        const sid = String(id);
        if (r.sut_ids && r.sut_ids.map(String).includes(sid)) return true;
        if (String(r.sut_id) === sid) return true;
        if (r.resource_type === 'sut' && String(r.resource_id) === sid) return true;
        return false;
      }
      if (type === 'agent') {
        const aid = String(id);
        if (r.agent_ids && r.agent_ids.includes(aid)) return true;
        if (String(r.agent_id) === aid) return true;
        if (r.resource_type === 'agent' && String(r.resource_id) === aid) return true;
        return false;
      }
      if (type === 'person') {
        const pid = String(id);
        if (r.person_ids && (r.person_ids.includes(pid) || r.person_ids.includes(id))) return true;
        if (String(r.person_name) === pid || (r.person_names && r.person_names.includes(pid))) return true;
        if (r.resource_type === 'person' && String(r.resource_id) === pid) return true;
        return false;
      }
      return true;
    });
  }

  getRangeLabel() {
    const months = [
      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
    ];
    const y = this.currentDate.getFullYear();
    const m = this.currentDate.getMonth();
    const d = this.currentDate.getDate();

    if (this.currentView === 'day') {
      return `${d}. ${months[m]} ${y}`;
    } else if (this.currentView === 'workweek') {
      const cur = new Date(this.currentDate);
      const day = cur.getDay();
      const diff = cur.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(cur.setDate(diff));
      const friday = new Date(cur.setDate(diff + 4));
      return `${monday.getDate()}. ${months[monday.getMonth()]} – ${friday.getDate()}. ${months[friday.getMonth()]} ${y}`;
    } else if (this.currentView === 'month') {
      return `${months[m]} ${y}`;
    } else if (this.currentView === 'year') {
      return `Jahr ${y}`;
    }
    return '';
  }

  render() {
    if (!this.mainContainer) return;

    const filteredReservations = this.getFilteredReservations();

    this.mainContainer.innerHTML = renderCalendarViewTemplate({
      currentView: this.currentView,
      currentDate: this.currentDate,
      currentRangeLabel: this.getRangeLabel(),
      reservations: filteredReservations,
      selectedReservation: this.selectedReservation,
      inspectorOpen: this.inspectorOpen,
      inspectorWidth: this.inspectorWidth,
      suts: this.suts,
      agents: this.agents,
      persons: this.persons
    });

    this.bindEvents();
    if (window.lucide) window.lucide.createIcons();
  }

  bindEvents() {
    if (!this.mainContainer) return;

    // 1. Navigation Prev, Today, Next
    const btnPrev = this.mainContainer.querySelector('#btn-cal-prev');
    const btnNext = this.mainContainer.querySelector('#btn-cal-next');
    const btnToday = this.mainContainer.querySelector('#btn-cal-today');

    if (btnPrev) btnPrev.addEventListener('click', () => this.navigateDate(-1));
    if (btnNext) btnNext.addEventListener('click', () => this.navigateDate(1));
    if (btnToday) btnToday.addEventListener('click', () => {
      this.currentDate = new Date();
      this.render();
    });

    // 2. Ansicht-Umschalter (Tag, Arbeitswoche, Monat, Jahr)
    this.mainContainer.querySelectorAll('[data-view-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-view-mode');
        this.currentView = mode;
        // Beim Wechsel auf die Tagesansicht: Tag aus der aktiven Reservierung fokussieren
        if (mode === 'day' && this.selectedReservation && this.selectedReservation.start_time) {
          this.currentDate = new Date(this.selectedReservation.start_time);
        }
        this.render();
      });
    });

    // 3. Modals öffnen
    const btnCreate = this.mainContainer.querySelector('#btn-create-reservation');
    const btnInspNew = this.mainContainer.querySelector('#btn-inspector-new-res');
    if (btnCreate) btnCreate.addEventListener('click', () => this.openReservationModal());
    if (btnInspNew) btnInspNew.addEventListener('click', () => this.openReservationModal());

    const btnSutMgr = this.mainContainer.querySelector('#btn-open-sut-manager');
    if (btnSutMgr) btnSutMgr.addEventListener('click', () => this.openSutManagerModal());

    // 4. Quick-Add Buttons (Datum oder Slot)
    this.mainContainer.querySelectorAll('[data-quick-add-date]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const d = btn.getAttribute('data-quick-add-date');
        this.openReservationModal({ defaultDate: d });
      });
    });

    this.mainContainer.querySelectorAll('[data-quick-add-slot]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const slot = btn.getAttribute('data-quick-add-slot');
        this.openReservationModal({ defaultSlot: slot });
      });
    });

    // 5. Jump to Week from Year/Month View (Buchung oder gebuchter Tag geklickt)
    this.mainContainer.querySelectorAll('[data-jump-res-week]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const resId = el.getAttribute('data-jump-res-week');
        const dateStr = el.getAttribute('data-jump-date');
        const res = this.reservations.find(r => String(r.id) === String(resId));
        if (res) {
          this.selectedReservation = res;
          this.inspectorOpen = true;
          if (res.start_time) {
            this.currentDate = new Date(res.start_time);
          }
        } else if (dateStr) {
          this.currentDate = new Date(dateStr);
        }
        this.currentView = 'workweek';
        this.render();
      });
    });

    this.mainContainer.querySelectorAll('[data-jump-date-week]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const dateStr = el.getAttribute('data-jump-date-week');
        if (dateStr) {
          this.currentDate = new Date(dateStr);
          this.currentView = 'workweek';
          this.render();
        }
      });
    });

    // Jump to Month from Year view (wenn man auf den Monats-Link klickt)
    this.mainContainer.querySelectorAll('[data-jump-to-month]').forEach(card => {
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        const ym = card.getAttribute('data-jump-to-month');
        if (ym) {
          const [y, m] = ym.split('-');
          this.currentDate = new Date(parseInt(y, 10), parseInt(m, 10), 1);
          this.currentView = 'month';
          this.render();
        }
      });
    });

    // 6. Reservierungs-Auswahl (Chips & Karten)
    this.mainContainer.querySelectorAll('[data-res-id]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const resId = el.getAttribute('data-res-id');
        const res = this.reservations.find(r => String(r.id) === String(resId));
        if (res) {
          this.selectedReservation = res;
          this.inspectorOpen = true;
          // Klick auf Buchung wechselt immer auf die Wochenansicht (sofern in Monats- oder Jahresansicht)
          if (this.currentView === 'year' || this.currentView === 'month') {
            if (res.start_time) {
              this.currentDate = new Date(res.start_time);
            }
            this.currentView = 'workweek';
          }
          this.render();
        }
      });
    });

    // 7. Inspector Toggle & Close
    const btnToggleInsp = this.mainContainer.querySelector('#btn-toggle-cal-inspector');
    if (btnToggleInsp) {
      btnToggleInsp.addEventListener('click', () => {
        this.inspectorOpen = !this.inspectorOpen;
        this.render();
      });
    }

    const btnCloseInsp = this.mainContainer.querySelector('#btn-close-inspector');
    if (btnCloseInsp) {
      btnCloseInsp.addEventListener('click', () => {
        this.inspectorOpen = false;
        this.render();
      });
    }

    // 8. Inspector Splitter
    const inspSplitter = this.mainContainer.querySelector('#calendar-inspector-splitter');
    const inspPanel = this.mainContainer.querySelector('#calendar-inspector-panel');
    if (inspSplitter && inspPanel) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.inspectorWidth;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = startX - e.clientX;
        const newWidth = Math.max(260, Math.min(650, startWidth + delta));
        this.inspectorWidth = newWidth;
        inspPanel.style.width = `${newWidth}px`;
      };

      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        inspSplitter.classList.remove('bg-sky-500');
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      inspSplitter.onmousedown = (e) => {
        e.preventDefault();
        isDragging = true;
        startX = e.clientX;
        startWidth = this.inspectorWidth;
        inspSplitter.classList.add('bg-sky-500');
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      };
    }

    // 9. Inspector Aktionen (Bearbeiten, Löschen, Status)
    const btnEditRes = this.mainContainer.querySelector('#btn-edit-reservation');
    if (btnEditRes) {
      btnEditRes.addEventListener('click', () => {
        const resId = btnEditRes.getAttribute('data-res-id');
        const res = this.reservations.find(r => String(r.id) === String(resId));
        if (res) this.openReservationModal({ isEdit: true, reservation: res });
      });
    }

    const btnDelRes = this.mainContainer.querySelector('#btn-delete-reservation');
    if (btnDelRes) {
      btnDelRes.addEventListener('click', async () => {
        const resId = btnDelRes.getAttribute('data-res-id');
        if (!confirm('Soll diese Reservierung wirklich gelöscht und die SUT freigegeben werden?')) return;
        await this.deleteReservation(resId);
      });
    }

    const btnActivateRes = this.mainContainer.querySelector('#btn-activate-reservation');
    if (btnActivateRes) {
      btnActivateRes.addEventListener('click', async () => {
        const resId = btnActivateRes.getAttribute('data-res-id');
        await this.updateReservationStatus(resId, 'ACTIVE');
      });
    }

    const btnCompleteRes = this.mainContainer.querySelector('#btn-complete-reservation');
    if (btnCompleteRes) {
      btnCompleteRes.addEventListener('click', async () => {
        const resId = btnCompleteRes.getAttribute('data-res-id');
        await this.updateReservationStatus(resId, 'COMPLETED');
      });
    }
  }

  navigateDate(direction) {
    const d = new Date(this.currentDate);
    if (this.currentView === 'day') {
      d.setDate(d.getDate() + direction);
    } else if (this.currentView === 'workweek') {
      d.setDate(d.getDate() + (direction * 7));
    } else if (this.currentView === 'month') {
      d.setMonth(d.getMonth() + direction);
    } else if (this.currentView === 'year') {
      d.setFullYear(d.getFullYear() + direction);
    }
    this.currentDate = d;
    this.render();
  }

  // =========================================================================
  // RESERVIERUNG MODAL CONTROLLER & LRU
  // =========================================================================
  getResNameLru() {
    try {
      const stored = localStorage.getItem('luprunner_res_name_lru');
      const list = stored ? JSON.parse(stored) : [];
      const set = new Set(Array.isArray(list) ? list.filter(Boolean) : []);
      if (this.reservations && this.reservations.length > 0) {
        for (const r of this.reservations) {
          if (r.name && r.name.trim()) set.add(r.name.trim());
        }
      }
      return Array.from(set).slice(0, 20);
    } catch (e) {
      return [];
    }
  }

  saveResNameLru(name) {
    if (!name || !name.trim()) return;
    try {
      const cleanName = name.trim();
      const stored = localStorage.getItem('luprunner_res_name_lru');
      const list = stored ? JSON.parse(stored) : [];
      const filtered = Array.isArray(list) ? list.filter(item => item !== cleanName) : [];
      filtered.unshift(cleanName);
      localStorage.setItem('luprunner_res_name_lru', JSON.stringify(filtered.slice(0, 25)));
    } catch (e) {
      console.warn('LRU save error:', e);
    }
  }

  updateTreeCategoryBadges(modalMount) {
    if (!modalMount) return;
    const sutChecked = modalMount.querySelectorAll('input[name="res-sut"]:checked').length;
    const sutTotal = modalMount.querySelectorAll('input[name="res-sut"]').length;
    const badgeSut = modalMount.querySelector('.tree-cat-badge-sut');
    if (badgeSut) badgeSut.textContent = `${sutChecked}/${sutTotal}`;

    const agentChecked = modalMount.querySelectorAll('input[name="res-agent"]:checked').length;
    const agentTotal = modalMount.querySelectorAll('input[name="res-agent"]').length;
    const badgeAgent = modalMount.querySelector('.tree-cat-badge-agent');
    if (badgeAgent) badgeAgent.textContent = `${agentChecked}/${agentTotal}`;

    const personChecked = modalMount.querySelectorAll('input[name="res-person"]:checked').length;
    const personTotal = modalMount.querySelectorAll('input[name="res-person"]').length;
    const badgePerson = modalMount.querySelector('.tree-cat-badge-person');
    if (badgePerson) badgePerson.textContent = `${personChecked}/${personTotal}`;
  }

  updateGroupBadgeAndState(groupBlock) {
    if (!groupBlock) return;
    const groupCb = groupBlock.querySelector('.cb-res-agent-group');
    const badge = groupBlock.querySelector('.tree-group-badge');
    const allChildren = groupBlock.querySelectorAll('input[name="res-agent"]');
    const checkedChildren = groupBlock.querySelectorAll('input[name="res-agent"]:checked');

    if (badge) {
      badge.textContent = `${checkedChildren.length}/${allChildren.length}`;
    }

    if (groupCb) {
      if (checkedChildren.length === 0) {
        groupCb.checked = false;
        groupCb.indeterminate = false;
      } else if (checkedChildren.length === allChildren.length) {
        groupCb.checked = true;
        groupCb.indeterminate = false;
      } else {
        groupCb.checked = false;
        groupCb.indeterminate = true;
      }
    }
  }

  updateModalCollisions(modalMount) {
    if (!modalMount) return;
    const startInput = modalMount.querySelector('#res-form-start');
    const durationInput = modalMount.querySelector('#res-form-duration');
    if (!startInput || !durationInput) return;

    const startVal = startInput.value;
    const durMinutes = parseInt(durationInput.value, 10) || 60;
    if (!startVal) return;

    const targetStart = new Date(startVal).getTime();
    const targetEnd = targetStart + durMinutes * 60 * 1000;
    if (isNaN(targetStart)) return;

    const currentResId = this.resModalState?.reservation?.id || null;

    // Finde alle überlappenden Reservierungen
    const overlapping = (this.reservations || []).filter(r => {
      if (currentResId && String(r.id) === String(currentResId)) return false;
      const s = new Date(r.start_time).getTime();
      const e = r.end_time ? new Date(r.end_time).getTime() : (s + (r.duration_minutes || 60) * 60 * 1000);
      if (isNaN(s) || isNaN(e)) return false;
      return s < targetEnd && e > targetStart;
    });

    // Map: "sut:ID" | "agent:ID" | "person:ID" / "person:NAME" -> { name, time }
    const collisionMap = new Map();

    overlapping.forEach(r => {
      const endTimeCalc = r.end_time || new Date(new Date(r.start_time).getTime() + (r.duration_minutes || 60) * 60000).toISOString();
      const timeStr = `${formatTimeLocal(r.start_time)} - ${formatTimeLocal(endTimeCalc)}`;
      const info = { name: r.name || 'Gebuchter Lasttest', time: timeStr };

      // SUTs
      const sutIds = [...(r.sut_ids || [])];
      if (r.sut_id) sutIds.push(r.sut_id);
      if (r.resource_type === 'sut' && r.resource_id) sutIds.push(r.resource_id);
      sutIds.forEach(id => collisionMap.set(`sut:${String(id)}`, info));

      // Agents
      const agentIds = [...(r.agent_ids || [])];
      if (r.agent_id) agentIds.push(r.agent_id);
      if (r.resource_type === 'agent' && r.resource_id) agentIds.push(r.resource_id);
      agentIds.forEach(id => collisionMap.set(`agent:${String(id)}`, info));

      // Persons
      const personIds = [...(r.person_ids || [])];
      if (r.person_name) personIds.push(r.person_name);
      if (r.resource_type === 'person' && r.resource_id) personIds.push(r.resource_id);
      personIds.forEach(id => {
        collisionMap.set(`person:${String(id)}`, info);
      });
    });

    let totalCollisions = 0;

    // Ressourcen im Baum hervorheben
    modalMount.querySelectorAll('.tree-item').forEach(item => {
      const cat = item.getAttribute('data-cat');
      const id = item.getAttribute('data-id');
      const name = item.getAttribute('data-name');
      const collision = (cat && id ? collisionMap.get(`${cat}:${id}`) : null) || 
                        (cat && name ? collisionMap.get(`${cat}:${name}`) : null);

      let tag = item.querySelector('.res-collision-tag');
      if (collision) {
        totalCollisions++;
        item.classList.add('has-collision');
        if (tag) {
          tag.classList.remove('hidden');
          tag.innerHTML = `
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center space-x-1" title="Kollision mit: ${escapeHtml(collision.name)} (${escapeHtml(collision.time)})">
              <i data-lucide="alert-triangle" class="w-3 h-3 text-rose-400 shrink-0"></i>
              <span class="truncate max-w-[140px]">Kollision: ${escapeHtml(collision.name)}</span>
            </span>
          `;
        }
      } else {
        item.classList.remove('has-collision');
        if (tag) {
          tag.classList.add('hidden');
          tag.innerHTML = '';
        }
      }
    });

    // Banner aktualisieren
    const banner = modalMount.querySelector('#res-tree-collision-banner');
    const bannerText = modalMount.querySelector('#res-tree-collision-banner-text');
    if (banner) {
      if (totalCollisions > 0) {
        banner.classList.remove('hidden');
        if (bannerText) {
          bannerText.textContent = `Achtung: ${totalCollisions} Ressource(n) kollidieren im gewählten Zeitraum mit bereits gebuchten Lasttests!`;
        }
      } else {
        banner.classList.add('hidden');
      }
    }

    if (window.lucide) window.lucide.createIcons();
  }

  openReservationModal(options = {}) {
    const { isEdit = false, reservation = null, defaultDate = '', defaultSlot = '' } = options;
    this.resModalState = { isEdit, reservation, defaultDate, defaultSlot };

    const modalMount = document.createElement('div');
    modalMount.id = 'modal-mount-reservation';
    modalMount.innerHTML = renderReservationModalTemplate({
      isEdit,
      reservation,
      suts: this.suts,
      agents: this.agents,
      persons: this.persons,
      defaultDate,
      defaultSlot,
      nameLru: this.getResNameLru()
    });
    document.body.appendChild(modalMount);

    if (window.lucide) window.lucide.createIcons();

    this.bindReservationModalEvents(modalMount);
  }

  bindReservationModalEvents(modalMount) {
    const backdrop = modalMount.querySelector('#reservation-modal-backdrop');
    const btnClose = modalMount.querySelector('#btn-close-res-modal');
    const btnCancel = modalMount.querySelector('#btn-cancel-res-modal');
    const close = () => modalMount.remove();

    if (btnClose) btnClose.addEventListener('click', close);
    if (btnCancel) btnCancel.addEventListener('click', close);
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
      });
    }

    // LRU Chip Klicks -> Feld sofort befüllen
    modalMount.querySelectorAll('.btn-lru-name-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const nameInput = modalMount.querySelector('#res-form-name');
        if (nameInput) {
          nameInput.value = chip.getAttribute('data-name') || '';
          nameInput.focus();
        }
      });
    });

    // Ressourcen-Tree: Kategorien auf-/zuklappen
    modalMount.querySelectorAll('.tree-cat-header').forEach(header => {
      header.addEventListener('click', (e) => {
        if (e.target.closest('.btn-cat-select-all') || e.target.closest('.btn-cat-select-none')) {
          return;
        }
        const cat = header.closest('.tree-category');
        const body = cat ? cat.querySelector('.tree-cat-body') : null;
        const chevron = header.querySelector('.tree-cat-chevron');
        if (body) {
          const isCollapsed = body.classList.contains('hidden') || body.classList.contains('collapsed');
          if (isCollapsed) {
            body.classList.remove('hidden', 'collapsed');
            chevron?.classList.remove('-rotate-90', 'collapsed');
          } else {
            body.classList.add('hidden', 'collapsed');
            chevron?.classList.add('-rotate-90', 'collapsed');
          }
        }
      });
    });

    // Ressourcen-Tree: Alle aufklappen / Alle einklappen
    const expandAllBtn = modalMount.querySelector('#btn-tree-expand-all');
    const collapseAllBtn = modalMount.querySelector('#btn-tree-collapse-all');
    if (expandAllBtn) {
      expandAllBtn.addEventListener('click', (e) => {
        e.preventDefault();
        modalMount.querySelectorAll('.tree-cat-body').forEach(b => b.classList.remove('hidden', 'collapsed'));
        modalMount.querySelectorAll('.tree-cat-chevron').forEach(c => c.classList.remove('-rotate-90', 'collapsed'));
      });
    }
    if (collapseAllBtn) {
      collapseAllBtn.addEventListener('click', (e) => {
        e.preventDefault();
        modalMount.querySelectorAll('.tree-cat-body').forEach(b => b.classList.add('hidden', 'collapsed'));
        modalMount.querySelectorAll('.tree-cat-chevron').forEach(c => c.classList.add('-rotate-90', 'collapsed'));
      });
    }

    // Ressourcen-Tree: Schnellsuche / Filterung über alle Komponenten
    const filterInput = modalMount.querySelector('#res-tree-filter');
    const clearFilterBtn = modalMount.querySelector('#btn-clear-tree-filter');
    if (filterInput) {
      const doFilter = () => {
        const q = filterInput.value.trim().toLowerCase();
        if (clearFilterBtn) clearFilterBtn.classList.toggle('hidden', !q);

        modalMount.querySelectorAll('.tree-category').forEach(cat => {
          let catHasVisible = false;
          cat.querySelectorAll('.tree-item').forEach(item => {
            const searchData = item.getAttribute('data-search') || '';
            const match = !q || searchData.includes(q);
            item.classList.toggle('hidden', !match);
            if (match) catHasVisible = true;
          });

          // Bei aktiver Suche gefundene Kategorien automatisch aufklappen
          if (q && catHasVisible) {
            cat.querySelector('.tree-cat-body')?.classList.remove('hidden', 'collapsed');
            cat.querySelector('.tree-cat-chevron')?.classList.remove('-rotate-90', 'collapsed');
          }
        });

        // Gruppen-Blöcke bei Suche filtern / aufklappen
        modalMount.querySelectorAll('.agent-group-block').forEach(grpBlock => {
          const hasVisible = Array.from(grpBlock.querySelectorAll('.tree-item')).some(it => !it.classList.contains('hidden'));
          grpBlock.classList.toggle('hidden', !hasVisible);
          if (q && hasVisible) {
            grpBlock.querySelector('.agent-group-items')?.classList.remove('hidden');
            grpBlock.querySelector('.group-chevron')?.classList.remove('-rotate-90');
          }
        });
      };
      filterInput.addEventListener('input', doFilter);
      if (clearFilterBtn) {
        clearFilterBtn.addEventListener('click', () => {
          filterInput.value = '';
          doFilter();
          filterInput.focus();
        });
      }
    }

    // Initialisiere Indeterminate-Zustände der Gruppen-Checkboxen
    modalMount.querySelectorAll('.cb-res-agent-group[data-indeterminate="true"]').forEach(cb => {
      cb.indeterminate = true;
    });

    // Ressourcen-Tree: "Alle" und "Keine" Schnellauswahl pro Kategorie
    modalMount.querySelectorAll('.btn-cat-select-all').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetName = btn.getAttribute('data-target');
        modalMount.querySelectorAll(`input[name="${targetName}"]`).forEach(cb => {
          if (!cb.closest('.tree-item')?.classList.contains('hidden')) {
            cb.checked = true;
          }
        });
        if (targetName === 'res-agent') {
          modalMount.querySelectorAll('.agent-group-block').forEach(blk => {
            this.updateGroupBadgeAndState(blk);
          });
        }
        this.updateTreeCategoryBadges(modalMount);
        this.updateModalCollisions(modalMount);
      });
    });

    modalMount.querySelectorAll('.btn-cat-select-none').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetName = btn.getAttribute('data-target');
        modalMount.querySelectorAll(`input[name="${targetName}"]`).forEach(cb => {
          cb.checked = false;
        });
        if (targetName === 'res-agent') {
          modalMount.querySelectorAll('.agent-group-block').forEach(blk => {
            this.updateGroupBadgeAndState(blk);
          });
        }
        this.updateTreeCategoryBadges(modalMount);
        this.updateModalCollisions(modalMount);
      });
    });

    // Gruppen-Checkbox Event: Wählt alle Agenten dieser Gruppe aus oder ab
    modalMount.querySelectorAll('.cb-res-agent-group').forEach(groupCb => {
      groupCb.addEventListener('change', (e) => {
        e.stopPropagation();
        const groupBlock = groupCb.closest('.agent-group-block');
        if (!groupBlock) return;
        const childCbs = groupBlock.querySelectorAll('input[name="res-agent"]');
        childCbs.forEach(child => {
          if (!child.closest('.tree-item')?.classList.contains('hidden')) {
            child.checked = groupCb.checked;
          }
        });
        groupCb.indeterminate = false;
        this.updateGroupBadgeAndState(groupBlock);
        this.updateTreeCategoryBadges(modalMount);
        this.updateModalCollisions(modalMount);
      });
    });

    // Einzelne Agent-Checkbox Event: Aktualisiert den Zustand der übergeordneten Gruppe
    modalMount.querySelectorAll('input[name="res-agent"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const groupBlock = cb.closest('.agent-group-block');
        if (groupBlock) {
          this.updateGroupBadgeAndState(groupBlock);
        }
      });
    });

    // Auf-/Zuklappen von Agenten-Gruppen im Reservierungsbaum
    modalMount.querySelectorAll('.agent-group-header').forEach(header => {
      header.addEventListener('click', (e) => {
        if (e.target.closest('.cb-res-agent-group')) return;
        const groupBlock = header.closest('.agent-group-block');
        const items = groupBlock?.querySelector('.agent-group-items');
        const chevron = header.querySelector('.group-chevron');
        if (items) {
          items.classList.toggle('hidden');
          if (chevron) {
            chevron.classList.toggle('-rotate-90', items.classList.contains('hidden'));
          }
        }
      });
    });

    // Checkbox-Änderungen aktualisieren die Zähler in den Kategorie-Headern
    modalMount.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        this.updateTreeCategoryBadges(modalMount);
      });
    });

    // Duration presets
    const startInput = modalMount.querySelector('#res-form-start');
    const durationInput = modalMount.querySelector('#res-form-duration');
    const durationPreset = modalMount.querySelector('#res-form-duration-preset');
    
    // Live-Kollisionsprüfung sofort initial ausführen
    this.updateModalCollisions(modalMount);

    if (startInput) {
      startInput.addEventListener('input', () => this.updateModalCollisions(modalMount));
      startInput.addEventListener('change', () => this.updateModalCollisions(modalMount));
    }

    if (durationInput) {
      durationInput.addEventListener('input', () => this.updateModalCollisions(modalMount));
      durationInput.addEventListener('change', () => this.updateModalCollisions(modalMount));
    }

    if (durationPreset && durationInput) {
      durationPreset.addEventListener('change', () => {
        if (durationPreset.value) {
          durationInput.value = durationPreset.value;
          this.updateModalCollisions(modalMount);
        }
      });
    }

    // Submit Form
    const submitBtn = modalMount.querySelector('#btn-submit-res-modal');
    const errorBox = modalMount.querySelector('#res-form-error');

    if (submitBtn) {
      submitBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        errorBox.classList.add('hidden');
        errorBox.textContent = '';

        const name = modalMount.querySelector('#res-form-name').value.trim();
        const startVal = modalMount.querySelector('#res-form-start').value;
        const durationVal = parseInt(durationInput.value, 10);
        const startTypeVal = modalMount.querySelector('input[name="start_type"]:checked')?.value || 'manuell';
        const notesVal = modalMount.querySelector('#res-form-notes').value.trim();

        // Multi-Ressourcen Checkboxen
        const sutCheckboxes = Array.from(modalMount.querySelectorAll('input[name="res-sut"]:checked'));
        const agentCheckboxes = Array.from(modalMount.querySelectorAll('input[name="res-agent"]:checked'));
        const personCheckboxes = Array.from(modalMount.querySelectorAll('input[name="res-person"]:checked'));

        const sutIds = sutCheckboxes.map(cb => cb.value.trim()).filter(Boolean);
        const agentIds = agentCheckboxes.map(cb => cb.value.trim()).filter(Boolean);
        const personIds = personCheckboxes.map(cb => cb.value.trim()).filter(Boolean);

        if (!name) {
          errorBox.textContent = 'Bitte eine Bezeichnung für die Reservierung angeben.';
          errorBox.classList.remove('hidden');
          return;
        }
        if (sutIds.length === 0) {
          errorBox.textContent = 'Bitte mindestens eine Anwendung (SUT) im Ressourcen-Baum auswählen.';
          errorBox.classList.remove('hidden');
          return;
        }
        if (agentIds.length === 0) {
          errorBox.textContent = 'Bitte mindestens einen Lasttest-Agenten im Ressourcen-Baum auswählen.';
          errorBox.classList.remove('hidden');
          return;
        }
        if (personIds.length === 0) {
          errorBox.textContent = 'Bitte mindestens eine ausführende Person (Tester) im Ressourcen-Baum auswählen.';
          errorBox.classList.remove('hidden');
          return;
        }
        if (!startVal) {
          errorBox.textContent = 'Bitte Startdatum und Uhrzeit angeben.';
          errorBox.classList.remove('hidden');
          return;
        }

        const payload = {
          name,
          sut_ids: sutIds,
          agent_ids: agentIds,
          person_ids: personIds,
          start_time: new Date(startVal).toISOString(),
          duration_minutes: durationVal,
          start_type: startTypeVal,
          notes: notesVal
        };

        try {
          const isEdit = this.resModalState && this.resModalState.isEdit;
          const editId = modalMount.querySelector('#res-form-id').value;
          const url = isEdit ? `/api/v1/reservations/${editId}` : '/api/v1/reservations';
          const method = isEdit ? 'PUT' : 'POST';

          submitBtn.disabled = true;
          submitBtn.textContent = 'Prüfe Kollisionen...';

          const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            const detail = errData.detail || 'Fehler beim Speichern der Reservierung';
            errorBox.textContent = detail;
            errorBox.classList.remove('hidden');
            submitBtn.disabled = false;
            submitBtn.textContent = isEdit ? 'Änderungen speichern' : 'Reservierung buchen';
            return;
          }

          const savedRes = await res.json();
          this.saveResNameLru(name);
          modalMount.remove();
          if (this.notifications) {
            this.notifications.show(`Reservierung "${savedRes.name}" erfolgreich gespeichert`, 'success');
          }
          await this.loadAllData();
          this.selectedReservation = savedRes;
          this.render();
        } catch (err) {
          console.error('[CalendarView] Fehler beim Speichern:', err);
          errorBox.textContent = 'Netzwerkfehler: ' + err.message;
          errorBox.classList.remove('hidden');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Erneut versuchen';
        }
      });
    }
  }

  // =========================================================================
  // SUT (SYSTEM UNDER TEST) MANAGER MODAL
  // =========================================================================
  openSutManagerModal() {
    this.sutModalOpen = true;
    const modalMount = document.createElement('div');
    modalMount.id = 'modal-mount-sut-manager';
    modalMount.innerHTML = renderSutManagerModalTemplate({ suts: this.suts });
    document.body.appendChild(modalMount);

    if (window.lucide) window.lucide.createIcons();

    this.bindSutModalEvents(modalMount);
  }

  bindSutModalEvents(modalMount) {
    const backdrop = modalMount.querySelector('#sut-manager-backdrop');
    const btnClose = modalMount.querySelector('#btn-close-sut-modal');
    const btnDone = modalMount.querySelector('#btn-done-sut-modal');
    const close = () => {
      modalMount.remove();
      this.sutModalOpen = false;
    };

    if (btnClose) btnClose.addEventListener('click', close);
    if (btnDone) btnDone.addEventListener('click', close);
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
      });
    }

    const nameInput = modalMount.querySelector('#sut-form-name');
    const envSelect = modalMount.querySelector('#sut-form-env');
    const urlInput = modalMount.querySelector('#sut-form-url');
    const keyInput = modalMount.querySelector('#sut-form-key');
    const colorInput = modalMount.querySelector('#sut-form-color');
    const idInput = modalMount.querySelector('#sut-form-id');
    const saveBtn = modalMount.querySelector('#btn-save-sut');
    const resetBtn = modalMount.querySelector('#btn-reset-sut-form');
    const heading = modalMount.querySelector('#sut-form-heading span');

    // Farbpalette Buttons binden
    modalMount.querySelectorAll('[data-palette-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hex = btn.getAttribute('data-palette-color');
        if (hex && colorInput) colorInput.value = hex;
      });
    });

    const resetForm = () => {
      idInput.value = '';
      nameInput.value = '';
      urlInput.value = '';
      keyInput.value = '';
      if (colorInput) colorInput.value = '#0284c7';
      envSelect.value = 'TEST';
      resetBtn.classList.add('hidden');
      saveBtn.textContent = 'SUT speichern';
      heading.textContent = 'Neue SUT anlegen';
    };

    if (resetBtn) resetBtn.addEventListener('click', resetForm);

    // Save SUT
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const name = nameInput.value.trim();
        const base_url = urlInput.value.trim();
        const environment = envSelect.value;
        const system_key = keyInput.value.trim() || name.toLowerCase().replace(/[^a-z0-9]/g, '-');
        const color = colorInput ? colorInput.value : '#0284c7';
        const editId = idInput.value;

        if (!name || !base_url) {
          alert('Bitte Name und Base URL angeben.');
          return;
        }

        const payload = { name, base_url, environment, system_key, color };
        const isEdit = !!editId;
        const url = isEdit ? `/api/v1/resources/suts/${editId}` : '/api/v1/resources/suts';
        const method = isEdit ? 'PUT' : 'POST';

        try {
          saveBtn.disabled = true;
          const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || 'Fehler beim Speichern der SUT');
            saveBtn.disabled = false;
            return;
          }

          if (this.notifications) {
            this.notifications.show(`SUT "${name}" gespeichert`, 'success');
          }
          await this.loadAllData();
          modalMount.remove();
          this.openSutManagerModal(); // Re-open with updated table
        } catch (err) {
          alert('Netzwerkfehler: ' + err.message);
          saveBtn.disabled = false;
        }
      });
    }

    // Edit SUT
    modalMount.querySelectorAll('[data-edit-sut]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sutId = btn.getAttribute('data-edit-sut');
        const s = this.suts.find(x => String(x.id) === String(sutId));
        if (s) {
          idInput.value = s.id;
          nameInput.value = s.name;
          urlInput.value = s.base_url;
          keyInput.value = s.system_key || '';
          if (colorInput) colorInput.value = s.color || '#0284c7';
          envSelect.value = s.environment || 'TEST';
          resetBtn.classList.remove('hidden');
          saveBtn.textContent = 'Änderungen speichern';
          heading.textContent = `SUT "${s.name}" bearbeiten`;
          nameInput.focus();
        }
      });
    });

    // Delete SUT
    modalMount.querySelectorAll('[data-delete-sut]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sutId = btn.getAttribute('data-delete-sut');
        if (!confirm('Soll diese SUT wirklich gelöscht werden?')) return;
        try {
          const res = await fetch(`/api/v1/resources/suts/${sutId}`, { method: 'DELETE' });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || 'Fehler beim Löschen');
            return;
          }
          if (this.notifications) this.notifications.show('SUT gelöscht', 'info');
          await this.loadAllData();
          modalMount.remove();
          this.openSutManagerModal();
        } catch (err) {
          alert('Fehler: ' + err.message);
        }
      });
    });
  }

  // =========================================================================
  // ACTIONS: STATUS UPDATE & DELETE RESERVATION
  // =========================================================================
  async updateReservationStatus(resId, status) {
    try {
      const res = await fetch(`/api/v1/reservations/${resId}/status?status=${encodeURIComponent(status)}`, {
        method: 'POST'
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.detail || 'Fehler beim Aktualisieren des Status');
        return;
      }
      if (this.notifications) {
        this.notifications.show(`Status auf ${status} gesetzt`, 'success');
      }
      await this.loadAllData();
    } catch (err) {
      console.error(err);
    }
  }

  async deleteReservation(resId) {
    try {
      const res = await fetch(`/api/v1/reservations/${resId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.detail || 'Fehler beim Löschen der Reservierung');
        return;
      }
      if (this.notifications) {
        this.notifications.show('Reservierung gelöscht und SUT freigegeben', 'info');
      }
      this.selectedReservation = null;
      await this.loadAllData();
    } catch (err) {
      console.error(err);
    }
  }

  closeModals() {
    const resM = document.getElementById('modal-mount-reservation');
    if (resM) resM.remove();
    const sutM = document.getElementById('modal-mount-sut-manager');
    if (sutM) sutM.remove();
  }
}
