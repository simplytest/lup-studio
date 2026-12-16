/**
 * settings_account_mixin.js
 * User administration, profile/password management, and active session controls for SettingsView.
 * Pure controller mixin without inline HTML (AGENTS.md §1).
 */

/**
 * Builds request headers with optional JSON content type and bearer auth token.
 */
function buildAuthHeaders(includeJson = false) {
  const token = localStorage.getItem('luprunner_token');
  return {
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  };
}

export const settingsAccountMixin = {
  /**
   * Binds user search, creation, editing, password reset, deletion, and list refresh controls.
   */
  attachUsersEvents() {
    const searchInput = this.mainContainer.querySelector('#input-user-search');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.searchQuery = e.target.value;
        this.renderMain();
        const nextInput = this.mainContainer.querySelector('#input-user-search');
        if (nextInput) {
          nextInput.focus();
          nextInput.selectionStart = nextInput.selectionEnd = nextInput.value.length;
        }
      };
    }

    const openCreateBtn = this.mainContainer.querySelector('#btn-create-user-open');
    if (openCreateBtn) {
      openCreateBtn.onclick = () => {
        this.isCreatingUser = true;
        this.editingUser = null;
        this.userFormData = {
          name: '',
          email: '',
          password: '',
          local_workspace_path: ''
        };
        this.renderMain();
      };
    }

    const cancelHandler = () => {
      this.isCreatingUser = false;
      this.editingUser = null;
      this.renderMain();
    };
    const cancelBtn1 = this.mainContainer.querySelector('#btn-cancel-user-form');
    const cancelBtn2 = this.mainContainer.querySelector('#btn-cancel-user-form-bottom');
    if (cancelBtn1) cancelBtn1.onclick = cancelHandler;
    if (cancelBtn2) cancelBtn2.onclick = cancelHandler;

    const saveFormBtn = this.mainContainer.querySelector('#btn-save-user-form');
    if (saveFormBtn) {
      saveFormBtn.onclick = () => this.handleSaveUserForm();
    }

    this.mainContainer.querySelectorAll('.btn-edit-user').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const user = this.users.find(u => u.id === uid);
        if (!user) return;
        this.editingUser = user;
        this.isCreatingUser = false;
        this.userFormData = {
          name: user.name || '',
          email: user.email || '',
          password: '',
          local_workspace_path: user.local_workspace_path || ''
        };
        this.renderMain();
      };
    });

    this.mainContainer.querySelectorAll('.btn-reset-password').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const user = this.users.find(u => u.id === uid);
        if (!user) return;
        const newPw = prompt(`Neues Passwort für '${user.name}' vergeben (mindestens 6 Zeichen):`);
        if (newPw && newPw.trim().length >= 6) {
          this.handleResetUserPassword(uid, newPw.trim());
        } else if (newPw !== null) {
          alert('Das Passwort muss mindestens 6 Zeichen lang sein.');
        }
      };
    });

    this.mainContainer.querySelectorAll('.btn-delete-user').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const uname = btn.getAttribute('data-user-name');
        if (confirm(`Sind Sie sicher, dass Sie das Benutzerkonto '${uname}' endgültig löschen möchten?`)) {
          this.handleDeleteUser(uid);
        }
      };
    });

    const refreshBtn = this.mainContainer.querySelector('#btn-refresh-users-list');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        await this.loadUsers();
        this.render();
      };
    }
  },

  /**
   * Validates and submits the inline user creation or edit form.
   */
  async handleSaveUserForm() {
    const name = this.mainContainer.querySelector('#input-form-name')?.value.trim() || '';
    const email = this.mainContainer.querySelector('#input-form-email')?.value.trim() || '';
    const password = this.mainContainer.querySelector('#input-form-password')?.value.trim() || '';
    const local_workspace_path = this.mainContainer.querySelector('#input-form-workspace')?.value.trim() || '';

    if (!name || !email) {
      this.showNotification('Bitte Name und E-Mail-Adresse angeben.', 'error');
      return;
    }

    const headers = buildAuthHeaders(true);

    try {
      if (this.editingUser) {
        const body = { name, email, local_workspace_path };
        if (password) {
          if (password.length < 6) {
            this.showNotification('Das Passwort muss mindestens 6 Zeichen lang sein.', 'error');
            return;
          }
          body.password = password;
        }

        const res = await fetch(`/api/v1/users/${this.editingUser.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(body)
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Fehler beim Aktualisieren des Benutzers.');
        }

        this.showNotification(`Benutzer '${name}' wurde erfolgreich aktualisiert.`);
      } else {
        if (!password || password.length < 6) {
          this.showNotification('Bitte ein Passwort mit mindestens 6 Zeichen vergeben.', 'error');
          return;
        }

        const res = await fetch('/api/v1/users', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name, email, password, local_workspace_path })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Fehler beim Erstellen des Benutzers.');
        }

        this.showNotification(`Benutzer '${name}' wurde erfolgreich angelegt.`);
      }

      this.isCreatingUser = false;
      this.editingUser = null;
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  },

  /**
   * Resets a managed user's password via the users API.
   */
  async handleResetUserPassword(userId, newPassword) {
    try {
      const res = await fetch(`/api/v1/users/${userId}`, {
        method: 'PUT',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ password: newPassword })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Zurücksetzen des Passworts.');
      }

      this.showNotification('Passwort wurde erfolgreich neu vergeben.');
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  },

  /**
   * Deletes a user account and refreshes the user list.
   */
  async handleDeleteUser(userId) {
    try {
      const res = await fetch(`/api/v1/users/${userId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(false)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Löschen des Benutzers.');
      }

      this.showNotification('Benutzer wurde erfolgreich gelöscht.');
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  },

  /**
   * Binds profile data and self-service password change handlers.
   */
  attachProfileEvents() {
    const saveProfileBtn = this.mainContainer.querySelector('#btn-save-profile-data');
    if (saveProfileBtn) {
      saveProfileBtn.onclick = async () => {
        const name = this.mainContainer.querySelector('#input-profile-name')?.value.trim();
        const ws = this.mainContainer.querySelector('#input-profile-workspace')?.value.trim();

        if (!name) {
          this.showNotification('Benutzername darf nicht leer sein.', 'error');
          return;
        }

        try {
          if (!this.currentUser) return;
          const res = await fetch(`/api/v1/users/${this.currentUser.id}`, {
            method: 'PUT',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ name, local_workspace_path: ws })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Speichern des Profils.');
          }

          const updated = await res.json();
          this.currentUser = updated;
          if (this.onUserUpdated) this.onUserUpdated(updated);
          this.showNotification('Profil erfolgreich in Datenbank gespeichert.');
        } catch (err) {
          this.showNotification(err.message, 'error');
        }
      };
    }

    const savePwBtn = this.mainContainer.querySelector('#btn-save-profile-password');
    if (savePwBtn) {
      savePwBtn.onclick = async () => {
        const newPw = this.mainContainer.querySelector('#input-profile-new-password')?.value;
        const confPw = this.mainContainer.querySelector('#input-profile-confirm-password')?.value;

        if (!newPw || newPw.length < 6) {
          this.showNotification('Das neue Passwort muss mindestens 6 Zeichen lang sein.', 'error');
          return;
        }

        if (newPw !== confPw) {
          this.showNotification('Die Passwörter stimmen nicht überein.', 'error');
          return;
        }

        try {
          if (!this.currentUser) return;
          const res = await fetch(`/api/v1/users/${this.currentUser.id}`, {
            method: 'PUT',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ password: newPw })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Ändern des Passworts.');
          }

          this.showNotification('Passwort erfolgreich geändert.');
          const p1 = this.mainContainer.querySelector('#input-profile-new-password');
          const p2 = this.mainContainer.querySelector('#input-profile-confirm-password');
          if (p1) p1.value = '';
          if (p2) p2.value = '';
        } catch (err) {
          this.showNotification(err.message, 'error');
        }
      };
    }
  },

  /**
   * Binds active session refresh and remote termination actions.
   */
  attachSessionsEvents() {
    const refSessions = this.mainContainer.querySelector('#btn-refresh-sessions');
    if (refSessions) {
      refSessions.onclick = async () => {
        await this.loadSessions();
        this.renderMain();
      };
    }

    this.mainContainer.querySelectorAll('.btn-terminate-session').forEach(btn => {
      btn.onclick = async () => {
        const sid = btn.getAttribute('data-session-id');
        if (!sid) return;
        if (!confirm('Möchten Sie diese Sitzung wirklich beenden?')) return;

        try {
          const res = await fetch(`/api/v1/users/sessions/${sid}`, {
            method: 'DELETE',
            headers: buildAuthHeaders(false)
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Beenden der Sitzung.');
          }

          this.showNotification('Sitzung wurde erfolgreich beendet.');
          await this.loadSessions();
          this.render();
        } catch (err) {
          this.showNotification(err.message, 'error');
        }
      };
    });
  }
};
