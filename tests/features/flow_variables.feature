Feature: Flow variables and reversible replacements
  As a test engineer
  I want to map test data and replace captured values in later requests
  So that flow variables remain explicit and reversible

  Scenario: Test data columns with the same name map to distinct variables
    Given a flow has two test data tables with an "id" column and distinct previews
    And the flow maps "userId" and "adminId" to their respective table ids
    When I resolve the flow variable mappings
    Then "userId" resolves to "u-17"
    And "adminId" resolves to "a-99"

  Scenario: Undoing one repeated replacement restores only that occurrence
    Given a request URL has two tracked "vars.session" replacements
    When I undo occurrence 2 of "vars.session" in the URL
    Then the undo succeeds
    And the URL is "{{ vars.session }}-very-long-token"
    And one tracked replacement remains

  Scenario: Select-to-extract replaces literal values in later request fields
    Given an HTTP flow has the literal value "a+b" in a request before and after the source node
    When I replace "a+b" in all subsequent requests with "session_id"
    Then 6 occurrences are replaced and tracked
    And all later request fields use "{{ vars.session_id }}"
    And the earlier request remains unchanged
