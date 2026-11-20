Feature: Run and report history
  As a load-test engineer
  I want to browse the run history of my projects through the backend API
  So that I can review past test executions and their results.

  Background:
    Given an authenticated user with a project named "Webshop" and a script named "checkout.js"

  Scenario: Listing runs of a project returns its runs
    Given a run for the script with status "completed"
    And a run for the script with status "failed"
    When the user requests the runs of the project
    Then the response status is 200
    And the response contains 2 runs

  Scenario: Filtering runs by status returns only matching runs
    Given a run for the script with status "completed"
    And a run for the script with status "failed"
    When the user requests the runs of the project filtered by status "failed"
    Then the response status is 200
    And the response contains 1 run
    And all returned runs have status "failed"

  Scenario: Requesting the runs of a foreign project is rejected
    Given a project owned by another user
    When the user requests the runs of the foreign project
    Then the response status is 404

  Scenario: Retrieving a single run resolves the display names
    Given a run for the script with status "completed"
    When the user requests the detail of that run
    Then the response status is 200
    And the run detail resolves the project name and script name and creator name

  Scenario: Listing all runs only includes the runs of the current user
    Given a run for the script with status "completed"
    And a run of another user in a foreign project
    When the user requests all runs
    Then the response status is 200
    And the response contains 1 run
