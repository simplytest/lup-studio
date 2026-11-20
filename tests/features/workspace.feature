Feature: Workspace management
  As a load-test engineer
  I want to manage the physical workspace, its test stands and the team stand through the API
  So that I can version, freeze and clone SUT states without touching Git directly.

  # --- Übersicht -------------------------------------------------------------
  Scenario: Requesting the workspace overview returns the active stand
    Given a project with a physical workspace
    When I request the workspace overview
    Then the response status is 200
    And the overview reports the workspace name "BDD Workspace"
    And the overview exposes at least one test stand

  Scenario: Requesting the overview without a physical workspace fails
    Given an authenticated user with a project without a physical workspace
    When I request the workspace overview
    Then the response status is 400

  Scenario: Requesting the overview of an unknown project returns 404
    Given a project with a physical workspace
    When I request the workspace overview of a random project
    Then the response status is 404

  # --- Manifest --------------------------------------------------------------
  Scenario: Reading the workspace manifest returns its raw content
    Given a project with a physical workspace
    When I request the workspace manifest
    Then the response status is 200
    And the manifest content contains the schema version

  Scenario: Reading a missing manifest returns 404
    Given a project with a physical workspace without a manifest
    When I request the workspace manifest
    Then the response status is 404

  Scenario: Saving a valid manifest persists it
    Given a project with a physical workspace
    When I save a valid workspace manifest with workspace name "Renamed Workspace"
    Then the response status is 200
    And the manifest content contains "Renamed Workspace"

  Scenario: Saving malformed JSON is rejected
    Given a project with a physical workspace
    When I save a workspace manifest with malformed JSON
    Then the response status is 400

  Scenario: Saving a non-object manifest is rejected
    Given a project with a physical workspace
    When I save a workspace manifest with a JSON array
    Then the response status is 400

  # --- Teststände ------------------------------------------------------------
  Scenario: Creating a test stand makes it active
    Given a project with a physical workspace
    When I create a test stand named "Release 1.0" with version "1.0"
    Then the response status is 201
    And the created test stand is named "Release 1.0"
    And the workspace overview reports that test stand as active

  Scenario: Creating a test stand without a display name is rejected
    Given a project with a physical workspace
    When I create a test stand without a display name
    Then the response status is 422

  Scenario: Activating a test stand switches the active stand
    Given a project with a physical workspace
    And a test stand named "Maintenance" with version "2.0"
    When I activate that test stand
    Then the response status is 200
    And the workspace overview reports that test stand as active

  Scenario: Activating an unknown test stand fails
    Given a project with a physical workspace
    When I activate the test stand "ghost"
    Then the response status is 400

  Scenario: Freezing a test stand creates a reference stand
    Given a project with a physical workspace
    And a test stand named "Regression" with version "3.0"
    When I freeze that test stand
    Then the response status is 200
    And the returned test stand has kind "reference"

  Scenario: Comparing two test stands returns a diff
    Given a project with a physical workspace
    And a test stand named "Baseline" with version "1.0"
    And a test stand named "Candidate" with version "1.1"
    When I compare the last two test stands
    Then the response status is 200
    And the action result is ok

  # --- Team-Stand ------------------------------------------------------------
  Scenario: Configuring the team stand stores the source
    Given a project with a physical workspace
    When I configure the team stand with mode "server" and label "Central Team Stand"
    Then the response status is 200
    And the returned team stand has mode "server"
    And the returned team stand has label "Central Team Stand"

  Scenario: Publishing changes succeeds
    Given a project with a physical workspace
    When I publish the workspace changes
    Then the response status is 200
    And the action result is ok

  Scenario: Syncing a local team stand reports no update
    Given a project with a physical workspace
    When I sync the workspace from the team stand
    Then the response status is 200
    And the action result reports no update

  # --- Klonen ----------------------------------------------------------------
  Scenario: Cloning the current stand creates a new workspace
    Given a project with a physical workspace
    When I clone the workspace in mode "current" into a new target
    Then the response status is 200
    And the clone includes the active test stand

  Scenario: Cloning all stands includes every stand
    Given a project with a physical workspace
    And a test stand named "Extra" with version "9.9"
    When I clone the workspace in mode "all" into a new target
    Then the response status is 200
    And the clone includes at least 2 test stands

  Scenario: Cloning into a non-empty target is rejected
    Given a project with a physical workspace
    When I clone the workspace into a non-empty target
    Then the response status is 400

  # --- Portable / Mehrrechner -----------------------------------------------
  Scenario: The overview reports portable as inactive by default
    Given a project with a physical workspace
    When I request the workspace overview
    Then the response status is 200
    And the overview reports portable as inactive

  Scenario: Enabling portability stores the flag and the user branch
    Given a project with a physical workspace
    When I enable portability with source location "ssh://git@team/stand.git"
    Then the response status is 200
    And the portable status is active
    And the portable remote url is "ssh://git@team/stand.git"
    And the portable branch starts with "homeoffice/"

  Scenario: Disabling portability clears the flag
    Given a project with a physical workspace
    When I enable portability with source location "ssh://git@team/stand.git"
    And I disable portability
    Then the response status is 200
    And the portable status is inactive

  Scenario: Syncing a portable workspace without a reachable remote reports a hint
    Given a project with a physical workspace
    And portability is enabled with an unreachable remote
    When I sync the portable workspace
    Then the response status is 200
    And the action result is not ok

  Scenario: Login sync without portable workspaces does nothing
    Given a project with a physical workspace
    When I trigger the portable sync for all workspaces
    Then the response status is 200
    And the sync summary reports 0 workspaces

  # --- HAR-Rezept: schlanke Persistenz ---------------------------------------
  Scenario: Creating a script compacts implicit default transaction mappings
    Given a project with a physical workspace
    When I create a script with a HAR recipe that mixes default and explicit transaction assignments
    Then the response status is 201
    And the stored HAR recipe keeps only explicit non-default transaction assignments

  Scenario: Updating a script compacts implicit default transaction mappings
    Given a project with a physical workspace
    And a script saved with a HAR recipe that mixes default and explicit transaction assignments
    When I update that script with a HAR recipe that mixes default and explicit transaction assignments
    Then the response status is 200
    And the stored HAR recipe keeps only explicit non-default transaction assignments

  # --- Wiederherstellbarer Workspace-Papierkorb -----------------------------
  Scenario: Deleting a workspace creates an archive and soft-deletes its database row
    Given a project with a physical workspace
    When I delete the project workspace
    Then the response status is 204
    And the workspace archive exists and contains its files
    And the project row is soft-deleted

  Scenario: Deleted workspaces are hidden from the project list and shown in the trash
    Given a project with a physical workspace
    When I delete the project workspace
    Then the response status is 204
    When I request the project list
    Then the response status is 200
    And the deleted project is hidden from the project list
    When I request the workspace trash
    Then the response status is 200
    And the deleted project is listed in the workspace trash

  Scenario: Restoring a deleted workspace restores its files and active status
    Given a project with a physical workspace
    When I delete the project workspace
    Then the response status is 204
    When I restore the deleted workspace
    Then the response status is 200
    And the workspace files and active database status are restored

  Scenario: Restoring a workspace with a destination conflict returns 409 without overwriting
    Given a project with a physical workspace
    When I delete the project workspace
    Then the response status is 204
    When I create conflicting content at the original workspace destination
    When I restore the deleted workspace
    Then the response status is 409
    And the destination content and archived workspace remain unchanged

  Scenario: Explicitly purging one workspace removes its archive and database row
    Given a project with a physical workspace
    When I delete the project workspace
    Then the response status is 204
    When I purge the deleted workspace
    Then the response status is 204
    And the purged workspace archive and database row are removed

  Scenario: Explicitly purging all workspaces removes every archive and database row
    Given a project with a physical workspace
    And a second project with a physical workspace
    When I delete both project workspaces
    When I purge all workspaces in the trash
    Then the response status is 200
    And all purged workspace archives and database rows are removed
