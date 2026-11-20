Feature: Flow compiler
  As the Flow Studio
  I want to compile a flow IR document into a runnable k6 script
  So that designed flows can be executed as k6 load tests.

  Scenario: Compiling an empty flow succeeds
    Given an empty flow named "BDD_Empty"
    When I compile the flow
    Then the compilation succeeds
    And the generated script imports the luprunner flow runtime

  Scenario: An HTTP request node is translated into a k6 request
    Given an empty flow named "BDD_Http"
    And the flow contains an HTTP GET request to "{{ base_url }}/health" with a status check of 200
    When I compile the flow
    Then the compilation succeeds
    And the generated script calls "http.get("
    And the generated script contains "checks.status(res, 200"

  Scenario: Compiling a flow with an unknown node type fails
    Given an empty flow named "BDD_Broken"
    And the flow contains a node of unknown type "does.not.exist"
    When I compile the flow
    Then the compilation fails

  Scenario: Declared test data is emitted into the script
    Given an empty flow named "BDD_Testdata"
    And the flow declares a test data source "users" with columns "username,password"
    When I compile the flow
    Then the compilation succeeds
    And the generated script contains "testdata.define("
