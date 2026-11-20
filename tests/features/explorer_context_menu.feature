Feature: Explorer context menus
  As a workspace user
  I want context-menu actions to match the selected artifact
  So that files can be opened, imported, exported, or deleted through the right workflow

  Scenario: A script context menu exposes export and keeps deletion last
    Given the Explorer context menus are analyzed
    Then the script context menu contains "Datei exportieren…"
    And the script context menu enables export
    And the script context menu places deletion last
    And export targets the selected script

  Scenario: Flow metadata enables only the Flow Studio action
    Given the Explorer context menus are analyzed
    Then the Flow Studio action is enabled for a flow artifact
    And the HAR Studio action is disabled for a flow artifact

  Scenario: HAR metadata enables only the HAR Studio action
    Given the Explorer context menus are analyzed
    Then the HAR Studio action is enabled for a HAR artifact
    And the Flow Studio action is disabled for a HAR artifact

  Scenario: An external file can be opened without an active workspace
    Given the Explorer context menus are analyzed
    Then the external file action is enabled without a workspace
    And script import is disabled without a workspace
    And the external file action reaches the application handler

  Scenario: An external editor can be explicitly imported from the temporary group
    Given the Explorer context menus are analyzed
    Then the external editor group exposes an import action

  Scenario: The open files group includes workspace and external files
    Given the Explorer context menus are analyzed
    Then the open files group lists both open files
    And only the external file offers workspace import
