Feature: Local agent executor API
  As the luprunner desktop frontend
  I want to control the on-demand local agent through its HTTP API
  So that single-VU validation runs can be deployed and executed locally.

  Scenario: The health endpoint reports an idle agent
    When I request the agent health status
    Then the response status is 200
    And the agent runtime status is "IDLE"

  Scenario: Deploying a script creates the run workspace
    When I deploy a k6 script named "smoke.js" for run "run-deploy-1"
    Then the response status is 200
    And the deployed run workspace contains the script "smoke.js"

  Scenario: Starting a run without a deployed script is rejected
    When I start run "run-missing-1" for script "nope.js"
    Then the response status is 404

  Scenario: Executing a shell command returns its output
    When I execute the command "echo hello-agent"
    Then the response status is 200
    And the command output contains "hello-agent"
