Feature: Sign-in and private navigation
  MyLibrary is private so readers and librarians must sign in before viewing the
  Catalog, My Library, or Reading Stats. The shell identifies the signed-in account on every page.

  Rule: Protected pages require an active session
    The shell shows the account email, role, links to Catalog and My Library, and
    a Sign out control on every signed-in page, including error pages.
    Only librarians also see the Moderation navigation link.

    Scenario Outline: Opening a private page while signed out
      When I open <page> while signed out
      Then I am taken to Sign in without seeing <page>

      Examples:
        | page       |
        | Catalog    |
        | My Library |

    Scenario Outline: Signing in as a seeded account
      Given I am on Sign in
      When I sign in with "<email>" and "password123"
      Then I land on Catalog
      And the shell identifies me as "<email>" with role "<role>"

      Examples:
        | email                     | role      |
        | reader1@mylibrary.local   | reader    |
        | reader2@mylibrary.local   | reader    |
        | librarian@mylibrary.local | librarian |

    Scenario: Navigating and refreshing keeps the same signed-in identity
      Given I am signed in as "reader2@mylibrary.local"
      When I follow the My Library link
      Then I see My Library
      When I refresh the page
      Then I still see My Library
      And the shell identifies me as "reader2@mylibrary.local" with role "reader"
      When I follow the Catalog link
      Then I land on Catalog

    Scenario: Signing out ends private access
      Given I am signed in as "reader1@mylibrary.local"
      When I sign out
      Then I am taken to Sign in
      When I refresh the page
      Then I am taken to Sign in
      When I reopen My Library
      Then I am taken to Sign in without seeing My Library
      And my previous session no longer grants access

  Rule: Sign-in errors are recoverable and only one attempt is made while pending

    Scenario Outline: Invalid credentials do not disclose account existence
      Given I am on Sign in
      When I try to sign in with "<email>" and "wrong-password"
      Then I stay signed out and see "Email or password is incorrect."
      When I sign in with "reader1@mylibrary.local" and "password123"
      Then I land on Catalog

      Examples:
        | email                   |
        | reader1@mylibrary.local |
        | unknown@mylibrary.local |

    Scenario: Blank sign-in fields identify what is missing
      Given I am on Sign in
      When I submit sign-in with both fields blank
      Then I see "Enter your email."
      And I see "Enter your password."
      When I sign in with "reader1@mylibrary.local" and "password123"
      Then I land on Catalog

    Scenario Outline: Leaving just one required field blank
      Given I am on Sign in
      When I try to sign in with "<email>" and "<password>"
      Then only the <field> field is marked missing

      Examples:
        | email                   | password    | field    |
        |                         | password123 | Email    |
        | reader1@mylibrary.local |             | Password |

    Scenario: Repeated submission while sign-in is pending
      Given I am on Sign in
      When I start signing in with "reader1@mylibrary.local" and "password123" and try again while it is pending
      Then I see that sign-in is underway
      When the first attempt finishes
      Then I land on Catalog
      And only one sign-in attempt was made

  Rule: Unknown destinations and missing permission produce distinct error states

    Scenario: Finding no page while signed out
      When I open an unknown page
      Then I see Page not found

    Scenario: An unknown page retains the signed-in shell
      Given I am signed in as "librarian@mylibrary.local"
      When I open an unknown page
      Then I see Page not found
      And the shell identifies me as "librarian@mylibrary.local" with role "librarian"

    Scenario: A reader cannot view librarian-only content
      Given a known view is limited to librarians
      When a reader is evaluated for that view
      Then the view shows Access denied instead of the restricted content

  Rule: The shell and sign-in remain usable at narrow widths and by keyboard
    Sign-in fields have labels. Pages identify their main content, and the signed-in
    shell identifies the primary navigation.

    Scenario: Signing in by keyboard on a narrow screen
      Given I am on Sign in on a narrow screen
      When I sign in by keyboard with "reader1@mylibrary.local" and "password123"
      Then I land on Catalog
      And the shell controls fit the screen
