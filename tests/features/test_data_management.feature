Feature: Test data management
  As a load-test engineer
  I want to manage test data pools and Redis instances through the TDM API
  So that scripts can be fed with external test data.

  Scenario: Creating a Redis instance returns its metadata
    When I create a Redis instance named "BDD Instance"
    Then the response status is 200
    And the created instance is named "BDD Instance"

  Scenario: Creating a pool without columns persists it
    When I create an empty data pool named "users"
    Then the response status is 200
    And the created pool is named "users"

  Scenario: Listing pools includes the created pool
    Given an empty data pool named "orders"
    When I list the data pools
    Then the response status is 200
    And the pool list contains "orders"

  Scenario: Creating a pool with a duplicate name is rejected
    Given an empty data pool named "customers"
    When I create an empty data pool named "customers"
    Then the response status is 400

  Scenario: Requesting an unknown pool returns 404
    When I request the pool with a random identifier
    Then the response status is 404

  Scenario: Deleting a pool removes it from the list
    Given an empty data pool named "temporary"
    When I delete that pool
    Then the response status is 200
    And the pool list does not contain "temporary"
