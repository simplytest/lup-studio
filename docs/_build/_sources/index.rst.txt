luprunner Dokumentation
=======================

.. image:: ../assets/app_icon_64.png
   :alt: luprunner Logo
   :align: right
   :width: 80px

**luprunner Studio – Enterprise Load Testing**

Eine Plattform zum Entwerfen, Aufzeichnen und Ausführen von verteilten
Lasttests. Die Architektur trennt die lokale Desktop-Anwendung (Frontend)
von einem Team-Server (Backend) und Remote-Agenten, die die eigentliche
Lastausführung übernehmen.

Zielgruppe
----------

Diese Dokumentation richtet sich an:

- **Endanwender** – Nutzer, die Lasttests erstellen und ausführen möchten
- **Entwickler** – Entwickler, die Plugins oder das System erweitern möchten
- **Betreiber** – Administratoren, die die Plattform aufsetzen und warten

.. toctree::
   :maxdepth: 2
   :caption: Für Endanwender

   user-guide/index

.. toctree::
   :maxdepth: 2
   :caption: Architektur

   architecture/overview
   architecture/components
   architecture/protocols
   architecture/data-model

.. toctree::
   :maxdepth: 2
   :caption: Komponenten

   backend/api
   agent/local-agent
   frontend/components

.. toctree::
   :maxdepth: 2
   :caption: Plugin-Entwicklung

   plugins/development

.. toctree::
   :maxdepth: 2
   :caption: Entwicklung & Betrieb

   testing/bdd
   design-system

.. toctree::
   :maxdepth: 2
   :caption: Referenz

   glossar
