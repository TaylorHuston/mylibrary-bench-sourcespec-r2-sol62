Feature: Public readiness

  Scenario: A ready MyLibrary reports its readiness without sign-in
    When I request readiness without signing in
    Then the app and database are reported ready
