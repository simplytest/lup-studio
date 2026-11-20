Feature: Request collection (Postman-style request workbench)
  As a test engineer
  I want to define, execute and stack HTTP requests with test data
  So that I can promote a validated stack into a luprunner flow

  Scenario: A request collection round-trips through serialization
    Given a request collection with one GET request to "https://api.example.com/v1/health"
    When I serialize and parse the request collection
    Then the collection keeps one request with method "GET" and url "https://api.example.com/v1/health"
    And the serialized collection carries an updated timestamp

  Scenario: A malformed request collection degrades to an empty collection
    Given a malformed request collection payload
    When I parse the request collection
    Then the parsed payload is a valid request collection with 0 requests

  Scenario: Only requests placed on the stack become flow nodes
    Given a request collection with a stacked request to "https://api.example.com/v1/a"
    And a request to "https://api.example.com/v1/b" that is not stacked
    When I promote the request collection to a flow
    Then the flow contains 1 http request node
    And the stacked request count is 1

  Scenario: A stacked request becomes an http request node with a status check
    Given a request collection with a stacked POST request to "https://api.example.com/v1/login" expecting status 201
    When I promote the request collection to a flow
    Then the flow node type is "http.request"
    And the flow node url is "https://api.example.com/v1/login"
    And the flow node expects status 201

  Scenario: The execution payload interpolates test data variables
    Given a request to "https://api.example.com/users/{{ userId }}"
    And the request declares the variable "userId" with value "42"
    When I build the execution payload
    Then the payload url is "https://api.example.com/users/42"

  Scenario: Query parameters are appended and encoded
    Given a request to "https://api.example.com/search?active=true"
    And the request has the query parameter "q" with value "hello world"
    When I build the execution payload
    Then the payload url is "https://api.example.com/search?active=true&q=hello%20world"

  Scenario: Disabled headers are excluded from the execution payload
    Given a request to "https://api.example.com/v1/health"
    And the request has a disabled header "X-Debug" with value "off"
    When I build the execution payload
    Then the payload does not contain the header "X-Debug"

  Scenario: A request without a body type produces no body
    Given a request to "https://api.example.com/v1/health" with body type "none"
    When I build the execution payload
    Then the payload body is empty

  Scenario: A JSON body request carries an automatic Content-Type header
    Given a request to "https://api.example.com/v1/items" with body type "json"
    When I build the execution payload
    Then the payload header "Content-Type" is "application/json"

  Scenario: An explicit Content-Type header is preserved
    Given a request to "https://api.example.com/v1/items" with body type "json"
    And the request has the header "Content-Type" with value "application/json; charset=utf-8"
    When I build the execution payload
    Then the payload header "Content-Type" is "application/json; charset=utf-8"

  Scenario: Cookies are sent as a Cookie header
    Given a request to "https://api.example.com/v1/items"
    And the request has the cookie "session" with value "abc123"
    And the request has the cookie "lang" with value "de"
    When I build the execution payload
    Then the payload header "Cookie" is "session=abc123; lang=de"
