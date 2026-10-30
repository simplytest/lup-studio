/**
 * correlation_rules_catalog.js
 * Zentrale LoadRunner-inspirierte Korrelations-Regelbibliothek (Microsoft, Oracle, SAP, Java/IBM, OAuth/SAML, Web Frameworks)
 * sowie Verwaltung und Persistenz benutzerdefinierter Extraktionsregeln ("Eigene Regeln").
 */

export const CORRELATION_VENDORS = [
  {
    id: 'custom',
    name: 'Eigene Regeln',
    label: 'Eigene Regeln',
    shortName: 'Eigene',
    icon: 'star',
    badgeClass: 'badge-amber',
    description: 'Persönliche & projektspezifische Extraktionsregeln für eigene Applikationen und APIs.'
  },
  {
    id: 'microsoft',
    name: 'Microsoft (.NET / ASP.NET / SharePoint / Entra ID)',
    label: 'Microsoft (.NET / ASP.NET / SharePoint / Entra ID)',
    shortName: 'Microsoft',
    icon: 'app-window',
    badgeClass: 'badge-indigo',
    description: 'Bekannte LoadRunner-Regeln für ASP.NET WebForms (__VIEWSTATE, __EVENTVALIDATION), MVC Anti-Forgery, SharePoint & Azure AD / Entra ID.'
  },
  {
    id: 'oracle',
    name: 'Oracle (Siebel / ADF / PeopleSoft / APEX / WebLogic)',
    label: 'Oracle (Siebel / ADF / PeopleSoft / APEX / WebLogic)',
    shortName: 'Oracle',
    icon: 'database',
    badgeClass: 'badge-rose',
    description: 'Klassische LoadRunner-Korrelationsregeln für Oracle Siebel (SWETS, SWEC, SRN), Oracle ADF (_adf.ctrl-state, ViewState), PeopleSoft (ICSID) & APEX.'
  },
  {
    id: 'sap',
    name: 'SAP (NetWeaver / Fiori OData / Web Dynpro / Portal)',
    label: 'SAP (NetWeaver / Fiori OData / Web Dynpro / Portal)',
    shortName: 'SAP',
    icon: 'layers',
    badgeClass: 'badge-teal',
    description: 'SAP Gateway x-csrf-token, sap-contextid, SAP Web Dynpro (sap-wd-secure-id, sap-ext-sid) & MYSAPSSO2.'
  },
  {
    id: 'java_ibm',
    name: 'Java Enterprise & IBM (JSF / Spring / WebSphere)',
    label: 'Java Enterprise & IBM (JSF / Spring / WebSphere)',
    shortName: 'Java & IBM',
    icon: 'coffee',
    badgeClass: 'badge-emerald',
    description: 'Jakarta EE / JSF ViewState, JSESSIONID, Spring Security CSRF, Spring WebFlow execution & IBM WebSphere LtpaToken2.'
  },
  {
    id: 'oauth_saml',
    name: 'OAuth 2.0 / OIDC / SAML 2.0 / SSO',
    label: 'OAuth 2.0 / OIDC / SAML 2.0 / SSO',
    shortName: 'OAuth & SAML',
    icon: 'shield-check',
    badgeClass: 'badge-purple',
    description: 'SAMLRequest, SAMLResponse, RelayState, OAuth2 access_token, refresh_token, id_token, code, state & Keycloak.'
  },
  {
    id: 'web_frameworks',
    name: 'Web Frameworks (Django / Rails / Laravel / PHP)',
    label: 'Web Frameworks (Django / Rails / Laravel / PHP)',
    shortName: 'Frameworks',
    icon: 'globe',
    badgeClass: 'badge-slate',
    description: 'CSRF- & Session-Tokens für Django (csrfmiddlewaretoken), Ruby on Rails (authenticity_token), Laravel (_token) & PHP.'
  }
];

export const BUILTIN_CORRELATION_RULES = [
  // =========================================================================
  // 1. MICROSOFT (.NET, ASP.NET, SharePoint, Entra ID / Azure AD, Dynamics)
  // =========================================================================
  {
    id: 'ms_viewstate',
    vendor: 'microsoft',
    name: 'ASP.NET __VIEWSTATE',
    varName: 'ms_viewstate',
    extractorType: 'boundary',
    leftBoundary: 'name="__VIEWSTATE" id="__VIEWSTATE" value="',
    rightBoundary: '"',
    extractPath: '__VIEWSTATE',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Extrahiert den verschlüsselten ASP.NET WebForms __VIEWSTATE aus versteckten HTML-Formularfeldern oder Delta-Updates.'
  },
  {
    id: 'ms_viewstategenerator',
    vendor: 'microsoft',
    name: 'ASP.NET __VIEWSTATEGENERATOR',
    varName: 'ms_viewstate_gen',
    extractorType: 'boundary',
    leftBoundary: 'name="__VIEWSTATEGENERATOR" id="__VIEWSTATEGENERATOR" value="',
    rightBoundary: '"',
    extractPath: '__VIEWSTATEGENERATOR',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Extrahiert die ASP.NET __VIEWSTATEGENERATOR Prüfsumme.'
  },
  {
    id: 'ms_eventvalidation',
    vendor: 'microsoft',
    name: 'ASP.NET __EVENTVALIDATION',
    varName: 'ms_eventvalidation',
    extractorType: 'boundary',
    leftBoundary: 'name="__EVENTVALIDATION" id="__EVENTVALIDATION" value="',
    rightBoundary: '"',
    extractPath: '__EVENTVALIDATION',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Extrahiert den ASP.NET PostBack __EVENTVALIDATION Sicherheits-Token.'
  },
  {
    id: 'ms_request_verification_token',
    vendor: 'microsoft',
    name: 'ASP.NET __RequestVerificationToken (Anti-Forgery)',
    varName: 'ms_verification_token',
    extractorType: 'html_input',
    leftBoundary: 'name="__RequestVerificationToken" type="hidden" value="',
    rightBoundary: '"',
    extractPath: '__RequestVerificationToken',
    locations: ['post_body', 'header:RequestVerificationToken'],
    enabledByDefault: true,
    description: 'ASP.NET MVC / Core Anti-Forgery CSRF-Token aus Hidden Input.'
  },
  {
    id: 'ms_sharepoint_digest',
    vendor: 'microsoft',
    name: 'SharePoint __REQUESTDIGEST (FormDigestValue)',
    varName: 'sp_request_digest',
    extractorType: 'html_input',
    leftBoundary: 'name="__REQUESTDIGEST" id="__REQUESTDIGEST" value="',
    rightBoundary: '"',
    extractPath: '__REQUESTDIGEST',
    locations: ['header:X-RequestDigest', 'post_body'],
    enabledByDefault: true,
    description: 'Microsoft SharePoint Sicherheits-Digest für REST- & CSOM-Schreiboperationen.'
  },
  {
    id: 'ms_entra_flowtoken',
    vendor: 'microsoft',
    name: 'Microsoft Entra ID / Azure AD flowToken (sFT)',
    varName: 'ms_flow_token',
    extractorType: 'regex',
    leftBoundary: '"sFT":"',
    rightBoundary: '"',
    extractPath: '(?:"sFT"\\s*:\\s*"|name="flowToken"[^>]*value=")([^"]+)"',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Dynamischer Login-Flow-Token (sFT / flowToken) bei Microsoft Entra ID / Azure AD / Office 365 Anmeldungen.'
  },
  {
    id: 'ms_entra_canary',
    vendor: 'microsoft',
    name: 'Microsoft Entra ID / Exchange OWA canary',
    varName: 'ms_canary_token',
    extractorType: 'boundary',
    leftBoundary: '"canary":"',
    rightBoundary: '"',
    extractPath: 'canary',
    locations: ['post_body', 'header:X-OWA-Canary'],
    enabledByDefault: true,
    description: 'Microsoft Entra ID & Outlook Web App (OWA) Canary CSRF-Schutztoken.'
  },
  {
    id: 'ms_entra_ctx',
    vendor: 'microsoft',
    name: 'Microsoft Entra ID / ADFS Login ctx',
    varName: 'ms_login_ctx',
    extractorType: 'boundary',
    leftBoundary: '"ctx":"',
    rightBoundary: '"',
    extractPath: 'ctx',
    locations: ['post_body', 'url_query'],
    enabledByDefault: true,
    description: 'Kontext-Token (ctx) bei Microsoft Entra ID & Active Directory Federation Services (ADFS).'
  },
  {
    id: 'ms_aspnet_sessionid',
    vendor: 'microsoft',
    name: 'IIS / ASP.NET_SessionId Cookie',
    varName: 'aspnet_session_id',
    extractorType: 'cookie',
    leftBoundary: 'ASP.NET_SessionId=',
    rightBoundary: ';',
    extractPath: 'ASP.NET_SessionId',
    locations: ['header:Cookie'],
    enabledByDefault: true,
    description: 'Standard-Sitzungscookie für Microsoft IIS und ASP.NET Applikationen.'
  },

  // =========================================================================
  // 2. ORACLE (Siebel CRM, Oracle ADF, PeopleSoft, APEX, WebLogic, Forms)
  // =========================================================================
  {
    id: 'ora_adf_viewstate',
    vendor: 'oracle',
    name: 'Oracle ADF / JSF javax.faces.ViewState',
    varName: 'ora_adf_viewstate',
    extractorType: 'regex',
    leftBoundary: 'name="javax.faces.ViewState" value="',
    rightBoundary: '"',
    extractPath: '(?:name="(?:javax|jakarta)\\.faces\\.ViewState"[^>]*value="|id="[^"]*ViewState[^"]*"[^>]*><!\\[CDATA\\[)([^"\\]]+)',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Oracle Application Development Framework (ADF) & JSF ViewState (HTML Input und PPR AJAX CDATA).'
  },
  {
    id: 'ora_adf_ctrl_state',
    vendor: 'oracle',
    name: 'Oracle ADF _adf.ctrl-state',
    varName: 'ora_adf_ctrl_state',
    extractorType: 'regex',
    leftBoundary: '_adf.ctrl-state=',
    rightBoundary: '&',
    extractPath: '_adf\\.ctrl-state=([A-Za-z0-9_!-]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Oracle ADF Controller-State URL-Parameter für Seitennavigation und Partial Page Rendering (PPR).'
  },
  {
    id: 'ora_adf_afrloop',
    vendor: 'oracle',
    name: 'Oracle ADF _afrLoop & Window-Id',
    varName: 'ora_afr_loop',
    extractorType: 'regex',
    leftBoundary: '_afrLoop=',
    rightBoundary: '&',
    extractPath: '_afrLoop=([0-9]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Dynamischer Redirect-Loop-Zähler (_afrLoop) in Oracle Fusion Middleware / ADF.'
  },
  {
    id: 'ora_siebel_swets',
    vendor: 'oracle',
    name: 'Oracle Siebel CRM SWETS (Timestamp)',
    varName: 'siebel_swets',
    extractorType: 'regex',
    leftBoundary: 'SWETS=',
    rightBoundary: '&',
    extractPath: 'SWETS=([0-9]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Siebel Web Engine Timestamp (SWETS) aus LoadRunner Siebel-Web-Korrelationskatalog.'
  },
  {
    id: 'ora_siebel_swec',
    vendor: 'oracle',
    name: 'Oracle Siebel CRM SWEC (Click Counter)',
    varName: 'siebel_swec',
    extractorType: 'regex',
    leftBoundary: 'SWEC=',
    rightBoundary: '&',
    extractPath: 'SWEC=([0-9]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Siebel Web Engine Click-Counter (SWEC) zur Synchronisation von Benutzerinteraktionen.'
  },
  {
    id: 'ora_siebel_srn',
    vendor: 'oracle',
    name: 'Oracle Siebel CRM SRN (Session Random Number)',
    varName: 'siebel_srn',
    extractorType: 'regex',
    leftBoundary: 'SRN=',
    rightBoundary: '&',
    extractPath: 'SRN=([A-Za-z0-9_-]{6,})',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Siebel Session Random Number (SRN) – zwingend erforderlich für Siebel HI / OpenUI Lasttests.'
  },
  {
    id: 'ora_siebel_sn',
    vendor: 'oracle',
    name: 'Oracle Siebel _sn Session Token',
    varName: 'siebel_sn',
    extractorType: 'regex',
    leftBoundary: '_sn=',
    rightBoundary: ';',
    extractPath: '_sn=([A-Za-z0-9._-]+)',
    locations: ['header:Cookie', 'url_query'],
    enabledByDefault: true,
    description: 'Siebel Session-Name (_sn) Cookie- und URL-Token.'
  },
  {
    id: 'ora_peoplesoft_icsid',
    vendor: 'oracle',
    name: 'Oracle PeopleSoft ICSID',
    varName: 'ps_icsid',
    extractorType: 'regex',
    leftBoundary: "name='ICSID' id='ICSID' value='",
    rightBoundary: "'",
    extractPath: "name=['\"]ICSID['\"][^>]*value=['\"]([^'\"]+)['\"]",
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Oracle PeopleSoft Internet Architecture (PIA) Session-ID (ICSID).'
  },
  {
    id: 'ora_peoplesoft_statenum',
    vendor: 'oracle',
    name: 'Oracle PeopleSoft ICStateNum',
    varName: 'ps_icstatenum',
    extractorType: 'regex',
    leftBoundary: "name='ICStateNum' id='ICStateNum' value='",
    rightBoundary: "'",
    extractPath: "name=['\"]ICStateNum['\"][^>]*value=['\"]([0-9]+)['\"]",
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Oracle PeopleSoft State-Sequenznummer (ICStateNum) für Seiten-Postbacks.'
  },
  {
    id: 'ora_apex_instance',
    vendor: 'oracle',
    name: 'Oracle APEX p_instance & p_page_submission_id',
    varName: 'apex_page_submission_id',
    extractorType: 'html_input',
    leftBoundary: 'name="p_page_submission_id" value="',
    rightBoundary: '"',
    extractPath: 'p_page_submission_id',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Oracle Application Express (APEX) Seiten-Submission-ID und Session-Instance.'
  },

  // =========================================================================
  // 3. SAP (NetWeaver, Fiori / OData Gateway, Web Dynpro, BSP, Portal)
  // =========================================================================
  {
    id: 'sap_x_csrf_token',
    vendor: 'sap',
    name: 'SAP Gateway / Fiori OData x-csrf-token',
    varName: 'sap_csrf_token',
    extractorType: 'header',
    leftBoundary: 'x-csrf-token: ',
    rightBoundary: '\r\n',
    extractPath: 'x-csrf-token',
    locations: ['header:x-csrf-token', 'header:X-CSRF-Token'],
    enabledByDefault: true,
    description: 'SAP NetWeaver Gateway & Fiori OData X-CSRF-Token (geliefert nach x-csrf-token: Fetch).'
  },
  {
    id: 'sap_contextid',
    vendor: 'sap',
    name: 'SAP OData / UI5 sap-contextid',
    varName: 'sap_context_id',
    extractorType: 'header',
    leftBoundary: 'sap-contextid: ',
    rightBoundary: '\r\n',
    extractPath: 'sap-contextid',
    locations: ['header:sap-contextid', 'header:Cookie'],
    enabledByDefault: true,
    description: 'SAP Soft-State / Stateful OData Session Context ID (sap-contextid).'
  },
  {
    id: 'sap_wd_secure_id',
    vendor: 'sap',
    name: 'SAP Web Dynpro sap-wd-secure-id',
    varName: 'sap_wd_secure_id',
    extractorType: 'regex',
    leftBoundary: 'sap-wd-secure-id=',
    rightBoundary: '&',
    extractPath: 'sap-wd-secure-id=([A-Za-z0-9_%-]+)',
    locations: ['post_body', 'url_query'],
    enabledByDefault: true,
    description: 'SAP Web Dynpro ABAP / Java Sicherheits-ID (sap-wd-secure-id).'
  },
  {
    id: 'sap_ext_sid',
    vendor: 'sap',
    name: 'SAP NetWeaver sap-ext-sid',
    varName: 'sap_ext_sid',
    extractorType: 'regex',
    leftBoundary: 'sap-ext-sid=',
    rightBoundary: '&',
    extractPath: 'sap-ext-sid=([A-Za-z0-9_%*-]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'SAP Extended Session ID (sap-ext-sid) für SAP GUI for HTML (WEBGUI) und BSP.'
  },
  {
    id: 'sap_mysapsso2',
    vendor: 'sap',
    name: 'SAP Portal MYSAPSSO2 Logon Ticket',
    varName: 'sap_mysapsso2',
    extractorType: 'cookie',
    leftBoundary: 'MYSAPSSO2=',
    rightBoundary: ';',
    extractPath: 'MYSAPSSO2',
    locations: ['header:Cookie'],
    enabledByDefault: true,
    description: 'SAP Single Sign-On Anmeldeticket-Cookie (MYSAPSSO2).'
  },

  // =========================================================================
  // 4. JAVA ENTERPRISE & IBM (Jakarta EE, Spring, WebSphere, JBoss)
  // =========================================================================
  {
    id: 'java_jsessionid',
    vendor: 'java_ibm',
    name: 'Java EE / Tomcat / WebLogic JSESSIONID',
    varName: 'jsessionid',
    extractorType: 'cookie',
    leftBoundary: 'JSESSIONID=',
    rightBoundary: ';',
    extractPath: 'JSESSIONID',
    locations: ['header:Cookie', 'url_query'],
    enabledByDefault: true,
    description: 'Standard Java Servlet Session-ID (Cookie und URL-Rewriting ;jsessionid=).'
  },
  {
    id: 'java_spring_csrf',
    vendor: 'java_ibm',
    name: 'Spring Security _csrf / XSRF-TOKEN',
    varName: 'spring_csrf_token',
    extractorType: 'html_input',
    leftBoundary: 'name="_csrf" value="',
    rightBoundary: '"',
    extractPath: '_csrf',
    locations: ['post_body', 'header:X-CSRF-TOKEN', 'header:X-XSRF-TOKEN'],
    enabledByDefault: true,
    description: 'Spring Security CSRF-Token aus HTML-Formular oder XSRF-TOKEN Cookie.'
  },
  {
    id: 'java_spring_webflow',
    vendor: 'java_ibm',
    name: 'Spring WebFlow execution Key (e1s1)',
    varName: 'spring_execution_key',
    extractorType: 'regex',
    leftBoundary: 'execution=',
    rightBoundary: '"',
    extractPath: '(?:name="execution"\\s+value="|[?&]execution=)(e[0-9]+s[0-9]+)',
    locations: ['url_query', 'post_body'],
    enabledByDefault: true,
    description: 'Spring WebFlow Zustands-Schlüssel (z. B. execution=e1s1).'
  },
  {
    id: 'ibm_websphere_ltpa',
    vendor: 'java_ibm',
    name: 'IBM WebSphere LtpaToken2 SSO',
    varName: 'ibm_ltpa_token2',
    extractorType: 'cookie',
    leftBoundary: 'LtpaToken2=',
    rightBoundary: ';',
    extractPath: 'LtpaToken2',
    locations: ['header:Cookie'],
    enabledByDefault: true,
    description: 'IBM WebSphere Application Server Lightweight Third-Party Authentication (LtpaToken2).'
  },

  // =========================================================================
  // 5. OAUTH 2.0 / OIDC / SAML 2.0 / SSO
  // =========================================================================
  {
    id: 'auth_oauth_access_token',
    vendor: 'oauth_saml',
    name: 'OAuth 2.0 / OIDC access_token (Bearer JWT)',
    varName: 'access_token',
    extractorType: 'json_body',
    leftBoundary: '"access_token":"',
    rightBoundary: '"',
    extractPath: 'access_token',
    locations: ['header:Authorization'],
    enabledByDefault: true,
    description: 'OAuth 2.0 Access-Token für Authorization: Bearer Header.'
  },
  {
    id: 'auth_oauth_refresh_token',
    vendor: 'oauth_saml',
    name: 'OAuth 2.0 refresh_token',
    varName: 'refresh_token',
    extractorType: 'json_body',
    leftBoundary: '"refresh_token":"',
    rightBoundary: '"',
    extractPath: 'refresh_token',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'OAuth 2.0 Refresh-Token zur Token-Erneuerung.'
  },
  {
    id: 'auth_oidc_id_token',
    vendor: 'oauth_saml',
    name: 'OpenID Connect (OIDC) id_token',
    varName: 'id_token',
    extractorType: 'json_body',
    leftBoundary: '"id_token":"',
    rightBoundary: '"',
    extractPath: 'id_token',
    locations: ['header:Authorization', 'post_body'],
    enabledByDefault: true,
    description: 'OIDC Identity-Token (JWT).'
  },
  {
    id: 'auth_saml_request',
    vendor: 'oauth_saml',
    name: 'SAML 2.0 SAMLRequest',
    varName: 'saml_request',
    extractorType: 'html_input',
    leftBoundary: 'name="SAMLRequest" value="',
    rightBoundary: '"',
    extractPath: 'SAMLRequest',
    locations: ['post_body', 'url_query'],
    enabledByDefault: true,
    description: 'Base64-kodiertes SAML 2.0 AuthnRequest-Token beim SSO-Redirect.'
  },
  {
    id: 'auth_saml_response',
    vendor: 'oauth_saml',
    name: 'SAML 2.0 SAMLResponse',
    varName: 'saml_response',
    extractorType: 'html_input',
    leftBoundary: 'name="SAMLResponse" value="',
    rightBoundary: '"',
    extractPath: 'SAMLResponse',
    locations: ['post_body'],
    enabledByDefault: true,
    description: 'Base64-kodierte SAML 2.0 Assertion (SAMLResponse) vom Identity Provider (IdP).'
  },
  {
    id: 'auth_saml_relaystate',
    vendor: 'oauth_saml',
    name: 'SAML 2.0 RelayState',
    varName: 'saml_relay_state',
    extractorType: 'html_input',
    leftBoundary: 'name="RelayState" value="',
    rightBoundary: '"',
    extractPath: 'RelayState',
    locations: ['post_body', 'url_query'],
    enabledByDefault: true,
    description: 'SAML 2.0 RelayState Begleitparameter.'
  },

  // =========================================================================
  // 6. WEB FRAMEWORKS & CMS (Django, Rails, Laravel, PHP, WordPress)
  // =========================================================================
  {
    id: 'fw_django_csrf',
    vendor: 'web_frameworks',
    name: 'Django csrfmiddlewaretoken',
    varName: 'django_csrf_token',
    extractorType: 'html_input',
    leftBoundary: 'name="csrfmiddlewaretoken" value="',
    rightBoundary: '"',
    extractPath: 'csrfmiddlewaretoken',
    locations: ['post_body', 'header:X-CSRFToken'],
    enabledByDefault: true,
    description: 'Python Django CSRF-Middleware-Token aus Formularfeldern.'
  },
  {
    id: 'fw_rails_authenticity',
    vendor: 'web_frameworks',
    name: 'Ruby on Rails authenticity_token',
    varName: 'rails_auth_token',
    extractorType: 'html_input',
    leftBoundary: 'name="authenticity_token" value="',
    rightBoundary: '"',
    extractPath: 'authenticity_token',
    locations: ['post_body', 'header:X-CSRF-Token'],
    enabledByDefault: true,
    description: 'Ruby on Rails CSRF authenticity_token.'
  },
  {
    id: 'fw_laravel_token',
    vendor: 'web_frameworks',
    name: 'Laravel _token / XSRF-TOKEN',
    varName: 'laravel_csrf_token',
    extractorType: 'html_input',
    leftBoundary: 'name="_token" value="',
    rightBoundary: '"',
    extractPath: '_token',
    locations: ['post_body', 'header:X-CSRF-TOKEN'],
    enabledByDefault: true,
    description: 'PHP Laravel Formular-_token und X-CSRF-TOKEN.'
  },
  {
    id: 'fw_phpsessid',
    vendor: 'web_frameworks',
    name: 'PHP PHPSESSID Session Cookie',
    varName: 'phpsessid',
    extractorType: 'cookie',
    leftBoundary: 'PHPSESSID=',
    rightBoundary: ';',
    extractPath: 'PHPSESSID',
    locations: ['header:Cookie'],
    enabledByDefault: true,
    description: 'Standard PHP Session-ID Cookie.'
  },
  {
    id: 'fw_wp_nonce',
    vendor: 'web_frameworks',
    name: 'WordPress _wpnonce',
    varName: 'wp_nonce',
    extractorType: 'html_input',
    leftBoundary: 'name="_wpnonce" value="',
    rightBoundary: '"',
    extractPath: '_wpnonce',
    locations: ['post_body', 'url_query', 'header:X-WP-Nonce'],
    enabledByDefault: true,
    description: 'WordPress Sicherheits-Nonce (_wpnonce) für Formular- und REST-Aktionen.'
  }
];

/**
 * Lädt die gespeicherte Korrelations-Konfiguration (deaktivierte/gelöschte Standardregeln + eigene/bearbeitete Regeln)
 */
export function loadCorrelationRulesConfig() {
  const defaultCfg = {
    disabledRuleIds: [],
    deletedRuleIds: [],
    customRules: []
  };
  try {
    const raw = localStorage.getItem('luprunner_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      const src = parsed.correlationRulesSettings || parsed.correlationRulesConfig;
      if (src) {
        return {
          disabledRuleIds: Array.isArray(src.disabledRuleIds) ? src.disabledRuleIds : [],
          deletedRuleIds: Array.isArray(src.deletedRuleIds) ? src.deletedRuleIds : [],
          customRules: Array.isArray(src.customRules) ? src.customRules : []
        };
      }
    }
  } catch (_) {}
  return defaultCfg;
}

/**
 * Speichert die Korrelations-Konfiguration im LocalStorage (und optional über Callback in DB)
 */
export function saveCorrelationRulesConfig(config) {
  const cleanConfig = {
    disabledRuleIds: Array.isArray(config?.disabledRuleIds) ? config.disabledRuleIds : [],
    deletedRuleIds: Array.isArray(config?.deletedRuleIds) ? config.deletedRuleIds : [],
    customRules: Array.isArray(config?.customRules) ? config.customRules : []
  };
  try {
    let cur = {};
    const raw = localStorage.getItem('luprunner_settings');
    if (raw) cur = JSON.parse(raw);
    cur.correlationRulesSettings = cleanConfig;
    cur.correlationRulesConfig = cleanConfig;
    localStorage.setItem('luprunner_settings', JSON.stringify(cur));
    window.dispatchEvent(new CustomEvent('luprunner:correlation_rules_updated', { detail: cleanConfig }));
  } catch (_) {}
  return cleanConfig;
}

/**
 * Fügt eine neue eigene Regel hinzu oder aktualisiert sie in den globalen Einstellungen (LocalStorage + Backend DB)
 */
export async function saveCustomRuleToLibrary(rule) {
  const cfg = loadCorrelationRulesConfig();
  const cleanRule = {
    id: rule.id && String(rule.id).startsWith('custom_') ? rule.id : `custom_${Date.now()}`,
    vendor: rule.vendor || 'custom',
    name: (rule.name || rule.token_name || 'Eigene Regel').trim(),
    varName: (rule.varName || rule.var_name || 'custom_token').trim().replace(/[^a-zA-Z0-9_]/g, '_'),
    extractorType: rule.extractorType || rule.extractor_type || 'boundary',
    leftBoundary: rule.leftBoundary ?? rule.lb ?? '',
    rightBoundary: rule.rightBoundary ?? rule.rb ?? '',
    extractPath: rule.extractPath ?? rule.extract_path ?? '',
    locations: Array.isArray(rule.locations) ? rule.locations : ['post_body', 'header:Authorization'],
    description: rule.description || 'Benutzerdefinierte Extraktionsregel',
    enabled: rule.enabled !== false,
    isCustom: true,
    createdAt: rule.createdAt || new Date().toISOString()
  };

  const idx = cfg.customRules.findIndex(r => r.id === cleanRule.id);
  if (idx >= 0) {
    cfg.customRules[idx] = cleanRule;
  } else {
    cfg.customRules.unshift(cleanRule);
  }

  saveCorrelationRulesConfig(cfg);

  // Auch ans Backend persistieren falls eingeloggt
  try {
    const token = localStorage.getItem('luprunner_token');
    if (token) {
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          settings_json: {
            correlationRulesSettings: cfg
          }
        })
      });
    }
  } catch (_) {}

  return cleanRule;
}

/**
 * Liefert alle Regeln (Eigene Regeln + LoadRunner Hersteller-Katalog) inkl. aktuellem enabled-Status
 */
export function getAllCorrelationRules(explicitConfig = null) {
  const cfg = explicitConfig || loadCorrelationRulesConfig();
  const disabledSet = new Set(cfg.disabledRuleIds || []);
  const deletedSet = new Set(cfg.deletedRuleIds || []);
  const builtinIdSet = new Set(BUILTIN_CORRELATION_RULES.map(r => r.id));

  // Überschriebene Builtin-Regeln vs. echte eigene Regeln trennen
  const overrideMap = new Map();
  const customList = [];

  for (const r of (cfg.customRules || [])) {
    if (!r || deletedSet.has(r.id)) continue;
    if (builtinIdSet.has(r.id)) {
      overrideMap.set(r.id, {
        ...r,
        isCustom: false,
        isModifiedBuiltin: true,
        enabled: r.enabled !== false && !disabledSet.has(r.id)
      });
    } else {
      customList.push({
        ...r,
        vendor: r.vendor || 'custom',
        isCustom: true,
        enabled: r.enabled !== false && !disabledSet.has(r.id)
      });
    }
  }

  const builtinList = BUILTIN_CORRELATION_RULES
    .filter(r => !deletedSet.has(r.id))
    .map(r => {
      if (overrideMap.has(r.id)) {
        return overrideMap.get(r.id);
      }
      return {
        ...r,
        isCustom: false,
        isModifiedBuiltin: false,
        enabled: !disabledSet.has(r.id)
      };
    });

  return [...customList, ...builtinList];
}

/**
 * Liefert nur die aktuell aktivierten Regeln
 */
export function getActiveCorrelationRules(explicitConfig = null) {
  return getAllCorrelationRules(explicitConfig).filter(r => r.enabled);
}

/**
 * Extrahiert einen Wert anhand einer Katalog- oder benutzerdefinierten Regel aus Response-Body & -Headern
 */
export function extractValueWithCatalogRule(rule, responseBody = '', responseHeaders = []) {
  const body = String(responseBody || '');
  const headers = Array.isArray(responseHeaders) ? responseHeaders : [];
  const type = (rule.extractorType || 'boundary').toLowerCase();

  // 1. Boundary (LoadRunner LB / RB)
  if (type === 'boundary') {
    const lb = rule.leftBoundary || '';
    const rb = rule.rightBoundary || '';
    if (lb) {
      const startIdx = body.indexOf(lb);
      if (startIdx !== -1) {
        const valStart = startIdx + lb.length;
        const endIdx = rb ? body.indexOf(rb, valStart) : body.length;
        if (endIdx !== -1 && endIdx > valStart) {
          const extracted = body.substring(valStart, endIdx).trim();
          if (extracted.length >= 2 && extracted.length <= 8192) {
            return extracted;
          }
        }
      }
    }
    // Fallback falls zusätzlich HTML-Input Name im extractPath steht
    if (rule.extractPath) {
      const val = extractHtmlInputByName(body, rule.extractPath);
      if (val) return val;
    }
    return null;
  }

  // 2. HTML Hidden Input (name="..." value="..." oder value="..." name="...")
  if (type === 'html_input') {
    const fieldName = rule.extractPath || rule.name;
    if (fieldName) {
      const val = extractHtmlInputByName(body, fieldName);
      if (val) return val;
    }
    if (rule.leftBoundary) {
      const startIdx = body.indexOf(rule.leftBoundary);
      if (startIdx !== -1) {
        const valStart = startIdx + rule.leftBoundary.length;
        const endIdx = body.indexOf(rule.rightBoundary || '"', valStart);
        if (endIdx !== -1 && endIdx > valStart) {
          return body.substring(valStart, endIdx);
        }
      }
    }
    return null;
  }

  // 3. Regulärer Ausdruck (Regex)
  if (type === 'regex' || type === 'regular_expression') {
    const pattern = rule.extractPath;
    if (pattern) {
      try {
        const re = new RegExp(pattern, 'i');
        const m = body.match(re);
        if (m && (m[1] || m[0])) {
          return (m[1] || m[0]).trim();
        }
      } catch (_) {}
    }
    return null;
  }

  // 4. JSON Body / JSONPath
  if (type === 'json_body' || type === 'json' || type === 'jsonpath') {
    if (!body.includes('{')) return null;
    try {
      const parsed = JSON.parse(body);
      const rawPath = (rule.extractPath || '').replace(/^\$\.?/, '');
      if (!rawPath) return null;
      const parts = rawPath.split('.');
      let cur = parsed;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in cur) {
          cur = cur[p];
        } else {
          cur = null;
          break;
        }
      }
      if (typeof cur === 'string' && cur.length >= 4) {
        return cur;
      }
    } catch (_) {}
    return null;
  }

  // 5. Response Header
  if (type === 'header') {
    const targetHeader = (rule.extractPath || '').toLowerCase().trim();
    if (!targetHeader) return null;
    for (const h of headers) {
      if ((h.name || '').toLowerCase() === targetHeader && h.value) {
        const val = h.value.trim();
        if (val.toLowerCase() !== 'fetch' && val.length >= 4) {
          return val;
        }
      }
    }
    return null;
  }

  // 6. Cookie (Set-Cookie)
  if (type === 'cookie') {
    const cookieName = (rule.extractPath || '').toLowerCase().trim();
    if (!cookieName) return null;
    for (const h of headers) {
      if ((h.name || '').toLowerCase() === 'set-cookie' && h.value) {
        const firstPart = h.value.split(';')[0] || '';
        const eqIdx = firstPart.indexOf('=');
        if (eqIdx > 0) {
          const cKey = firstPart.substring(0, eqIdx).trim().toLowerCase();
          const cVal = firstPart.substring(eqIdx + 1).trim();
          if ((cKey === cookieName || cKey.startsWith(cookieName)) && cVal.length >= 4) {
            return cVal;
          }
        }
      }
    }
    return null;
  }

  return null;
}

function extractHtmlInputByName(html, inputName) {
  if (!html || !inputName) return null;
  const escaped = inputName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Reihenfolge 1: name="..." ... value="..."
  const re1 = new RegExp(`<input[^>]*name=["']${escaped}["'][^>]*value=["']([^"']+)["']`, 'i');
  const m1 = html.match(re1);
  if (m1 && m1[1]) return m1[1];

  // Reihenfolge 2: value="..." ... name="..."
  const re2 = new RegExp(`<input[^>]*value=["']([^"']+)["'][^>]*name=["']${escaped}["']`, 'i');
  const m2 = html.match(re2);
  if (m2 && m2[1]) return m2[1];

  return null;
}

/**
 * Testet eine Regel gegen einen Beispiel-Response-Text (für den Live-Tester in den Einstellungen)
 */
export function testCorrelationRuleOnSample(rule, sampleText = '') {
  const raw = String(sampleText || '');
  if (!raw.trim()) {
    return { matched: false, value: '', details: 'Bitte Beispiel-Response-Text eingeben.' };
  }

  // Extrahiere optionale Header-Zeilen falls vorhanden (Format "Header-Name: Wert")
  const sampleHeaders = [];
  raw.split(/\r?\n/).forEach(line => {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < 60 && !line.trim().startsWith('<') && !line.trim().startsWith('{')) {
      sampleHeaders.push({
        name: line.substring(0, colonIdx).trim(),
        value: line.substring(colonIdx + 1).trim()
      });
    }
  });

  const val = extractValueWithCatalogRule(rule, raw, sampleHeaders);
  if (val !== null && val !== undefined && val !== '') {
    return {
      matched: true,
      value: val,
      details: `Treffer! Wert erfolgreich extrahiert (${val.length} Zeichen) → let ${rule.varName || 'token'} = "${val.length > 60 ? val.substring(0, 60) + '...' : val}"`
    };
  }
  return {
    matched: false,
    value: '',
    details: 'Kein Treffer im angegebenen Beispieltext gefunden. Prüfe Left/Right Boundary, Regex oder Feldnamen.'
  };
}

/**
 * Durchsucht analysierte HAR-Einträge anhand aller aktiven Katalog- und Benutzerregeln
 * und liefert gefundene Korrelationen zurück.
 */
export function scanHarEntriesWithCatalogRules(entries = [], existingCorrelations = []) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const activeRules = getActiveCorrelationRules();
  const discovered = [];
  const seenKeys = new Set(
    (existingCorrelations || []).map(c => `${c.var_name}::${c.exact_value || c.value_sample}`)
  );

  for (let i = 0; i < entries.length; i++) {
    const srcEntry = entries[i];
    const resBody = srcEntry.response_body || srcEntry.response_body_preview || '';
    const resHeaders = srcEntry.response_headers || [];
    if (!resBody && resHeaders.length === 0) continue;

    for (const rule of activeRules) {
      const extractedVal = extractValueWithCatalogRule(rule, resBody, resHeaders);
      if (!extractedVal || extractedVal.length < 4) continue;

      const dedupKey = `${rule.varName}::${extractedVal}`;
      if (seenKeys.has(dedupKey)) continue;

      // Prüfe ob der extrahierte Wert (oder der Parametername) in nachfolgenden Requests verwendet wird
      let targetEntry = null;
      const foundLocations = [];

      for (let j = i + 1; j < entries.length; j++) {
        const tgt = entries[j];
        const reqUrl = tgt.url || '';
        const reqPost = tgt.post_data || '';
        const reqHeaders = tgt.request_headers || [];

        for (const h of reqHeaders) {
          if (h.value && h.value.includes(extractedVal)) {
            foundLocations.push(`header:${h.name}`);
          }
        }
        if (reqPost && reqPost.includes(extractedVal)) {
          foundLocations.push('post_body');
        }
        if (reqUrl && reqUrl.includes(extractedVal)) {
          foundLocations.push('url_query');
        }

        if (foundLocations.length > 0) {
          targetEntry = tgt;
          break;
        }
      }

      // Wenn in nachfolgendem Request verwendet ODER es eine explizite Benutzerregel ("custom") ist
      if (targetEntry || rule.isCustom) {
        seenKeys.add(dedupKey);
        discovered.push({
          id: `cat_${rule.id}_${i}`,
          rule_id: rule.id,
          vendor: rule.vendor,
          token_name: rule.name,
          var_name: rule.varName,
          extractor_type: rule.extractorType,
          extract_path: rule.extractPath || rule.leftBoundary || rule.name,
          left_boundary: rule.leftBoundary || '',
          right_boundary: rule.rightBoundary || '',
          exact_value: extractedVal,
          value_sample: extractedVal.length <= 28 ? extractedVal : `${extractedVal.substring(0, 12)}...${extractedVal.substring(extractedVal.length - 8)}`,
          source_entry_id: srcEntry.id ?? i,
          target_entry_id: targetEntry ? (targetEntry.id ?? i + 1) : null,
          source_url: srcEntry.path || srcEntry.url || '/',
          target_url: targetEntry ? (targetEntry.path || targetEntry.url || '/') : 'Nachfolgende Requests',
          locations: foundLocations.length > 0 ? Array.from(new Set(foundLocations)) : (rule.locations || ['post_body']),
          auto_apply: true,
          is_custom: !!rule.isCustom,
          is_catalog_rule: true
        });
      }
    }
  }

  return discovered;
}

