Feature: Review flagging and librarian moderation
  Signed-in readers and librarians can report written reviews that may violate
  community guidelines. Librarians can dismiss reports or hide reviews without
  changing the author's personal reading data.

  Rule: Each account can have one open flag on another author's visible written review
    A flag requires a nonblank reason. Self-flagging, duplicate open flags,
    and flags on hidden or rating-only contributions are rejected. Flagging
    alone does not change review visibility or rating eligibility.

    Scenario: Correcting a blank reason and rejecting a duplicate flag
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "A Review to Report" with ISBN "9781234569204"
      When I open the details for ISBN "9781234569204"
      And I submit a rating of "4.25" with review "My thoughts on this book."
      Then I see the written review "My thoughts on this book." by "reader1@mylibrary.local"
      And that review has no flag control
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I am using a narrow screen
      And I open the details for ISBN "9781234569204"
      And I start flagging "My thoughts on this book."
      And I submit a flag reason of "  " using the keyboard
      Then I see "Enter a reason for flagging this review."
      And the flag form fits the screen
      When I submit a flag reason of "Personal attack" using the keyboard
      Then I see "Review flagged."
      And I see the written review "My thoughts on this book." by "reader1@mylibrary.local"
      And the book's rating summary is "4.25 out of 5 — 1 rating"
      When I start flagging "My thoughts on this book."
      And I submit a flag reason of "Another report" using the keyboard
      Then I see "You already have an open flag on this review."
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I follow the Moderation link
      Then the open flag "Personal attack" shows "My thoughts on this book." for "A Review to Report"
      When I dismiss the flag "Personal attack"
      Then I see "No open flags."

  Rule: Only librarians can open or act on the moderation queue
    Readers never see its navigation link or queue contents. Signed-out
    visitors go to Sign in. Direct actions require librarian permission.

    Scenario: The moderation page is not available to visitors or readers
      When I open the moderation page directly
      Then I am taken to Sign in without seeing Moderation
      When I sign in as the catalog account "reader2@mylibrary.local"
      Then the primary navigation has no Moderation link
      When I open the moderation page directly
      Then I see "Access denied"
      And the shell identifies me as "reader2@mylibrary.local" with role "reader"
      And the primary navigation has no Moderation link

  Rule: Dismissing one flag preserves the review and other flags
    The queue shows only open flags and the review's current text, not a snapshot.
    If a review or its book is removed, its flags are no longer actionable.

    Scenario: Dismissing one of two flags on an edited review
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "A Review with Two Flags" with ISBN "9781234569211"
      When I open the details for ISBN "9781234569211"
      And I submit a rating of "4.25" with review "Original review wording."
      Then I see the written review "Original review wording." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I open the details for ISBN "9781234569211"
      And I flag "Original review wording." for "First report"
      Then I see "Review flagged."
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I open the details for ISBN "9781234569211"
      And I flag "Original review wording." for "Second report"
      Then I see "Review flagged."
      When I sign out
      And I sign in as the catalog account "reader1@mylibrary.local"
      And I open the details for ISBN "9781234569211"
      And I submit a rating of "4.25" with review "Current review wording."
      Then I see the written review "Current review wording." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I follow the Moderation link
      Then the open flag "First report" shows "Current review wording." for "A Review with Two Flags"
      And the open flag "Second report" shows "Current review wording." for "A Review with Two Flags"
      When I dismiss the flag "First report"
      Then the flag "First report" is no longer open
      When I refresh the page
      Then the open flag "Second report" shows "Current review wording." for "A Review with Two Flags"
      And the flag "First report" is no longer open
      When I open the details for ISBN "9781234569211"
      Then I see the written review "Current review wording." by "reader1@mylibrary.local"
      And the book's rating summary is "4.25 out of 5 — 1 rating"
      When I follow the Moderation link
      And I dismiss the flag "Second report"
      Then I see "No open flags."

  Rule: Hiding requires confirmation and a reason and resolves every open flag on the review
    A hidden review is excluded from the community review list and its rating
    from both public summaries, regardless of reading status or retained finishes.
    The author sees the hide reason, but not the reports or reporter identities.
    The hidden contribution cannot be edited, deleted, or replaced by the author.
    Hiding does not change the author's personal rating, shelf, or reading goal.

    Scenario: Hiding the last eligible rated review
      Given I have a fresh reader account "moderated-author@mylibrary.local"
      And I am signed in as "moderated-author@mylibrary.local"
      And the catalog contains "A Moderated Book" with ISBN "9781234569228"
      When I open the details for ISBN "9781234569228"
      And I mark the book finished with date "2022-04-20"
      And I submit a rating of "4.25" with review "This review will be hidden."
      Then I see the written review "This review will be hidden." by "moderated-author@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I open the details for ISBN "9781234569228"
      And I flag "This review will be hidden." for "First private report"
      Then I see "Review flagged."
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I am using a narrow screen
      And I open the details for ISBN "9781234569228"
      And I flag "This review will be hidden." for "Second private report"
      Then I see "Review flagged."
      When I follow the Moderation link
      And I open the hide confirmation for the flag "First private report"
      And I submit a hide reason of " " using the keyboard
      Then I see "Enter a reason for hiding this review."
      And the hide confirmation fits the screen
      When I cancel hiding the review
      Then the open flag "First private report" shows "This review will be hidden." for "A Moderated Book"
      And the open flag "Second private report" shows "This review will be hidden." for "A Moderated Book"
      When I open the details for ISBN "9781234569228"
      Then I see the written review "This review will be hidden." by "moderated-author@mylibrary.local"
      And the book's rating summary is "4.25 out of 5 — 1 rating"
      When I follow the Moderation link
      And I open the hide confirmation for the flag "Second private report"
      And I submit a hide reason of "Personal attacks violate the guidelines." using the keyboard
      Then I see "No open flags."
      When I refresh the page
      Then I see "No open flags."
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I search the catalog for "9781234569228"
      Then the catalog result for "A Moderated Book" shows "Unrated — 0 ratings"
      When I select the catalog book "A Moderated Book"
      Then the book's rating summary is "Unrated — 0 ratings"
      And there are no written reviews
      And I do not see "Personal attacks violate the guidelines."
      When I sign out
      And I sign in as the catalog account "moderated-author@mylibrary.local"
      And I open the details for ISBN "9781234569228"
      Then my hidden review notice gives the reason "Personal attacks violate the guidelines."
      And I have no controls to edit, delete, or repost my hidden review
      And I do not see "First private report"
      And I do not see "Second private report"
      When I follow the My Library link
      Then my shelf lists "A Moderated Book" as "Finished"
      And the library entry for "A Moderated Book" shows "Personal rating: 4.25 out of 5"
      When I view my reading goal for 2022
      Then my reading goal shows "1 book finished in 2022. Set a target for this year."
