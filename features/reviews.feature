Feature: Quarter-star ratings and community reviews
  Signed-in readers and librarians can rate books in the shared catalog and
  read the community's written reviews on book details.

  Rule: Each account owns one contribution per book
    A contribution needs a rating, non-blank review text, or both. When supplied,
    a rating must be from 0.25 through 5.00 in increments of 0.25. The author can
    clear either the rating or the text while keeping the other.
    No shelf entry is required. Only the author can edit or individually delete
    a contribution that is not hidden by moderation; deletion requires confirmation.
    A hidden contribution cannot be edited, deleted, or replaced by the author.

    Scenario: Saving, editing, and removing my contribution
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "My First Review" with ISBN "9781234569006"
      When I open the details for ISBN "9781234569006"
      And I submit a rating of "0.25" with review ""
      Then the book's rating summary is "0.25 out of 5 — 1 rating"
      And there are no written reviews
      When I submit a rating of "5.00" with review "Worth another read."
      Then the book's rating summary is "5.00 out of 5 — 1 rating"
      And I see the written review "Worth another read." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "reader1@mylibrary.local"
      And I open the details for ISBN "9781234569006"
      Then I see the written review "Worth another read." by "reader1@mylibrary.local"
      When I cancel deleting my rating and review
      Then the book's rating summary is "5.00 out of 5 — 1 rating"
      And I see the written review "Worth another read." by "reader1@mylibrary.local"
      When I submit a rating of "5.00" with review ""
      Then there are no written reviews
      And the book's rating summary is "5.00 out of 5 — 1 rating"
      When I submit a rating of "5.00" with review "Worth another read."
      Then I see the written review "Worth another read." by "reader1@mylibrary.local"
      When I confirm deleting my rating and review
      Then the book's rating summary is "Unrated — 0 ratings"
      And there are no written reviews

    Scenario Outline: An invalid rating does not overwrite a saved contribution
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "A Rating to Keep" with ISBN "<isbn>"
      When I open the details for ISBN "<isbn>"
      And I submit a rating of "4.25" with review "An excellent read."
      Then I see the written review "An excellent read." by "reader1@mylibrary.local"
      When I submit a rating of "<invalid>" with review "This should not replace it."
      Then I see the rating error "Enter a rating from 0.25 to 5.00 in steps of 0.25."
      When I refresh the page
      Then the book's rating summary is "4.25 out of 5 — 1 rating"
      And I see the written review "An excellent read." by "reader1@mylibrary.local"

      Examples:
        | invalid | isbn          |
        | 0       | 9781234569013 |
        | 3.60    | 9781234569020 |
        | 5.25    | 9781234569037 |

    Scenario: A librarian can read another account's review without managing it
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "Two Independent Ratings" with ISBN "9781234569044"
      When I open the details for ISBN "9781234569044"
      And I submit a rating of "4.25" with review "The pacing worked for me."
      Then I see the written review "The pacing worked for me." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I open the details for ISBN "9781234569044"
      Then I see the written review "The pacing worked for me." by "reader1@mylibrary.local"
      And I have no rating or review of my own to edit or delete
      When I submit a rating of "3.25" with review ""
      Then the book's rating summary is "3.75 out of 5 — 2 ratings"
      And I see the written review "The pacing worked for me." by "reader1@mylibrary.local"
      When I follow the Catalog link
      And I search the catalog for "9781234569044"
      Then the catalog result for "Two Independent Ratings" shows "3.75 out of 5 — 2 ratings"
      And the catalog does not show the written review "The pacing worked for me."

    Scenario: Submitting a rating from the keyboard on a narrow screen
      Given I am signed in as "reader1@mylibrary.local"
      And I am using a narrow screen
      And the catalog contains "A Book for Keyboard Readers" with ISBN "9781234569051"
      When I open the details for ISBN "9781234569051"
      And I submit a rating of "1.75" using the keyboard
      Then the book's rating summary is "1.75 out of 5 — 1 rating"
      And the rating and review controls fit the screen

  Rule: Average and count include only eligible ratings
    The same rules apply to the mean and count on book details and in the
    catalog. Without a retained finish, a rating is excluded while the
    current read is Did Not Finish, or while it is Reading with an earlier
    Did Not Finish read still in history. Progress alone does not end that
    exclusion; a finish does. Correcting the only Did Not Finish read to
    Reading without keeping an abandoned attempt does not exclude the rating.
    Removing the shelf entry also clears any reading-based exclusion.
    A retained finish keeps one rating eligible, never an extra rating.
    These rules do not hide the written review. A review hidden by moderation
    stays absent and its rating is excluded even after a finish. Text-only
    reviews have no rating to count. Other accounts cannot see private
    reading history or individual exclusions.

    Scenario: A written review can be saved without rating the book
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "A Book Reviewed Without Stars" with ISBN "9781234569082"
      When I open the details for ISBN "9781234569082"
      And I submit a rating of "" with review "I especially liked the ending."
      Then I see the written review "I especially liked the ending." by "reader1@mylibrary.local" without a rating
      And the book's rating summary is "Unrated — 0 ratings"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I search the catalog for "9781234569082"
      Then the catalog result for "A Book Reviewed Without Stars" shows "Unrated — 0 ratings"
      When I select the catalog book "A Book Reviewed Without Stars"
      Then I see the written review "I especially liked the ending." by "reader1@mylibrary.local" without a rating
      When I submit a rating of "4.25" with review ""
      Then the book's rating summary is "4.25 out of 5 — 1 rating"
      And I see the written review "I especially liked the ending." by "reader1@mylibrary.local" without a rating
      When I follow the Catalog link
      And I search the catalog for "9781234569082"
      Then the catalog result for "A Book Reviewed Without Stars" shows "4.25 out of 5 — 1 rating"

    Scenario: A Did Not Finish review stays visible while its only rating is excluded
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "An Unfinished Read" with ISBN "9781234569068"
      When I open the details for ISBN "9781234569068"
      And I submit a rating of "1.25" with review "The first chapters were slow."
      Then the book's rating summary is "1.25 out of 5 — 1 rating"
      When I mark the book Did Not Finish at "20" "Pages" with reason "Private reason for stopping"
      Then the book's rating summary is "Unrated — 0 ratings"
      And I see the written review "The first chapters were slow." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I search the catalog for "9781234569068"
      Then the catalog result for "An Unfinished Read" shows "Unrated — 0 ratings"
      When I select the catalog book "An Unfinished Read"
      Then the book's rating summary is "Unrated — 0 ratings"
      And I see the written review "The first chapters were slow." by "reader1@mylibrary.local"
      And I do not see "Reason: Private reason for stopping"
      When I sign out
      And I sign in as the catalog account "reader1@mylibrary.local"
      And I open the details for ISBN "9781234569068"
      And I change my shelf status to "Reading"
      Then the book's rating summary is "1.25 out of 5 — 1 rating"
      When I mark the book Did Not Finish at "22" "Pages" with reason "Still not for me"
      Then the book's rating summary is "Unrated — 0 ratings"
      When I confirm removing the book from my shelf
      Then the book's rating summary is "1.25 out of 5 — 1 rating"
      And I see the written review "The first chapters were slow." by "reader1@mylibrary.local"
      When I follow the Catalog link
      And I search the catalog for "9781234569068"
      Then the catalog result for "An Unfinished Read" shows "1.25 out of 5 — 1 rating"

    Scenario: A retained finish keeps one rating eligible after a Did Not Finish re-read
      Given I have a fresh reader account "reread-rating@mylibrary.local"
      And I am signed in as "reread-rating@mylibrary.local"
      And the catalog contains "A Book Worth Revisiting" with ISBN "9781234569099"
      When I open the details for ISBN "9781234569099"
      And I mark the book finished with date "2024-04-20"
      And I submit a rating of "4.25" with review "I enjoyed my first read."
      Then the book's rating summary is "4.25 out of 5 — 1 rating"
      When I log a Did Not Finish re-read at "25" "Pages" with reason "Private stopping reason"
      Then the book's rating summary is "4.25 out of 5 — 1 rating"
      When I follow the Catalog link
      And I search the catalog for "A Book Worth Revisiting"
      Then the catalog result for "A Book Worth Revisiting" shows "4.25 out of 5 — 1 rating"
      When I select the catalog book "A Book Worth Revisiting"
      And I confirm removing read "Earlier read: Finished — 2024-04-20"
      Then I see "On your shelf: Did Not Finish"
      And the book's rating summary is "Unrated — 0 ratings"
      And I see the written review "I enjoyed my first read." by "reread-rating@mylibrary.local"
      When I follow the Catalog link
      And I search the catalog for "A Book Worth Revisiting"
      Then the catalog result for "A Book Worth Revisiting" shows "Unrated — 0 ratings"

  Rule: Catalog deletion removes contributions only when it removes the book

    Scenario: Ratings and reviews do not prevent deletion of an unshelved book
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains a new unshelved book "A Book with a Review" with ISBN "9781234569075"
      When I open the details for ISBN "9781234569075"
      And I submit a rating of "3.75" with review "Do not carry this review over."
      Then I see the written review "Do not carry this review over." by "reader1@mylibrary.local"
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I open the details for ISBN "9781234569075"
      And I cancel deletion of the book
      Then I see the written review "Do not carry this review over." by "reader1@mylibrary.local"
      When I confirm deletion of the book
      And I open the details for ISBN "9781234569075"
      Then I see that the book was not found
      Given the catalog contains "A Re-added Book" with ISBN "9781234569075"
      When I open the details for ISBN "9781234569075"
      Then the book's rating summary is "Unrated — 0 ratings"
      And there are no written reviews
