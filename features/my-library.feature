Feature: Personal Library and Annual Reading Goal
  Readers and librarians can find their own books and see how many they finished in a calendar year.

  Rule: My Library shows the signed-in account's shelf and personal ratings
    Each book appears once. Its current shelf status determines what it shows
    and which status filters it matches, regardless of prior reads. Reading
    shows the latest saved position, Finished shows the completion date, and
    Did Not Finish shows the stopping point and reason. A personal rating is
    shown even for a book marked Did Not Finish.
    A text-only review is unrated; other people's ratings never fill the gap.

    Scenario: Seeing saved reading details and personal ratings on one page
      Given I have a fresh reader account "library-details@mylibrary.local"
      And I am signed in as "library-details@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I add the book to my shelf as "Reading"
      And I save progress at "45" "Pages"
      And I submit a rating of "" with review "Notes without stars"
      Then I see the written review "Notes without stars" by "library-details@mylibrary.local" without a rating
      When I open the details for ISBN "9780140449136"
      And I mark the book Did Not Finish at "0" "Percent" with reason "Not this year"
      And I submit a rating of "2.25" with review "Not for me"
      Then the book's rating summary is "Unrated — 0 ratings"
      When I open the details for ISBN "9780547928227"
      And I mark the book finished with date "2024-12-31"
      Then I see "Completion date: 2024-12-31"
      When I follow the My Library link
      Then my shelf lists "Dune" as "Reading"
      And the library entry for "Dune" shows "By Frank Herbert"
      And the library entry for "Dune" shows "Saved position: 45 pages"
      And the library entry for "Dune" shows "Personal rating: Unrated"
      And my shelf lists "The Odyssey" as "Did Not Finish"
      And the library entry for "The Odyssey" shows "Stopped at: 0%"
      And the library entry for "The Odyssey" shows "Reason: Not this year"
      And the library entry for "The Odyssey" shows "Personal rating: 2.25 out of 5"
      And my shelf lists "The Hobbit" as "Finished"
      And the library entry for "The Hobbit" shows "Completion date: 2024-12-31"

  Rule: Search, status, and sort are bookmarkable without sharing shelf data
    Search matches part of the title or any author, ignoring case. Search and
    status restrictions combine; either can be left unrestricted. My Library
    distinguishes a shelf with no matches from a shelf with no books.
    A fresh view defaults to title A–Z. Recently updated uses shelf saves,
    not catalog or rating edits. Personal rating sorts highest first with
    unrated last. Recency and rating ties are ordered by title.

    Scenario: Reopening a bookmarked search in another account
      Given I have a fresh reader account "library-bookmark@mylibrary.local"
      And I have a fresh librarian account "library-other@mylibrary.local"
      And I am signed in as "library-bookmark@mylibrary.local"
      When I open the details for ISBN "9780141439600"
      And I add the book to my shelf as "Reading"
      And I open the details for ISBN "9780141439563"
      And I add the book to my shelf as "Want to read"
      And I follow the My Library link
      And I view my library searching for "dIcKeNs" with status "Reading" and sort "Recently updated"
      Then my library results are "A Tale of Two Cities"
      When I bookmark the library and refresh the page
      Then the library controls show search "dIcKeNs", status "Reading", and sort "Recently updated"
      And my library results are "A Tale of Two Cities"
      When I sign out
      And I return using the library bookmark
      Then I am taken to Sign in without seeing My Library
      When I sign in as the catalog account "library-other@mylibrary.local"
      And I open the details for ISBN "9780141439563"
      And I add the book to my shelf as "Reading"
      And I return using the library bookmark
      Then the library controls show search "dIcKeNs", status "Reading", and sort "Recently updated"
      And my library results are "Great Expectations"
      When I view my library searching for "great expectations" with status "Finished" and sort "Title (A–Z)"
      Then my library shows no matches
      When I clear my library filters
      Then my library results are "Great Expectations"

    Scenario: Sorting by title, latest shelf save, and personal rating
      Given I have a fresh reader account "library-sort@mylibrary.local"
      And I am signed in as "library-sort@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I add the book to my shelf as "Reading"
      And I submit a rating of "4.75" with review ""
      Then the book's rating summary is "4.75 out of 5 — 1 rating"
      When I open the details for ISBN "9780451526342"
      And I add the book to my shelf as "Want to read"
      And I submit a rating of "2.50" with review ""
      Then the book's rating summary is "2.50 out of 5 — 1 rating"
      When I open the details for ISBN "9780547928227"
      And I add the book to my shelf as "Reading"
      And I open the details for ISBN "9780441172719"
      And I save progress at "10" "Pages"
      Then I see "Saved position: 10 pages"
      When I follow the My Library link
      Then my library results are "Animal Farm, Dune, The Hobbit"
      When I view my library searching for "" with status "All statuses" and sort "Recently updated"
      Then my library results are "Dune, The Hobbit, Animal Farm"
      When I view my library searching for "" with status "All statuses" and sort "Personal rating (highest first)"
      Then my library results are "Dune, Animal Farm, The Hobbit"

  Rule: Each account has at most one reading target per calendar year
    The goal defaults to the current calendar year. Targets are positive whole
    numbers, and a rejected save leaves the saved target unchanged. Without a
    target, the finished count still appears. Both roles can set their own targets.

    Scenario: Saving independent targets and correcting an invalid target
      Given I have a fresh librarian account "library-targets@mylibrary.local"
      And I am signed in as "library-targets@mylibrary.local"
      And I am using a narrow screen
      When I follow the My Library link
      Then I see "Your shelf is empty."
      And the reading goal defaults to the current year
      When I view my reading goal for 2020
      Then my reading goal shows "0 books finished in 2020. Set a target for this year."
      When I set my reading target to "12" using the keyboard
      Then my reading goal shows "0 of 12 books finished in 2020."
      And the library and goal controls fit the screen
      When I set my reading target to "0"
      Then my reading goal rejects the target "0"
      And my reading goal shows "0 of 12 books finished in 2020."
      When I view my reading goal for 2021
      And I set my reading target to "1"
      Then my reading goal shows "0 of 1 book finished in 2021."
      When I refresh the page
      Then my reading goal shows "0 of 1 book finished in 2021."
      When I sign out
      And I sign in as the catalog account "library-targets@mylibrary.local"
      And I follow the My Library link
      And I view my reading goal for 2020
      Then my reading goal shows "0 of 12 books finished in 2020."

  Rule: Annual progress counts all retained finishes by their saved completion year
    Count each Finished read from the signed-in account, even if it is not
    current or is a repeat finish of the same book. Reading at 100%, Want to
    read, and Did Not Finish do not count. Library filters do not change the
    count, which can exceed the goal. Correcting a finished read or removing
    one session affects only that read. Removing the shelf entry removes all
    that book's finishes from the account's goals.

    Scenario: Counting across New Year and after reopening or removing a book
      Given I have a fresh reader account "library-year@mylibrary.local"
      And I am signed in as "library-year@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2023-12-31"
      Then I see "Completion date: 2023-12-31"
      When I open the details for ISBN "9780547928227"
      And I mark the book finished with date "2024-01-01"
      Then I see "Completion date: 2024-01-01"
      When I open the details for ISBN "9780140449136"
      And I mark the book Did Not Finish at "90" "Percent" with reason "Stopped"
      Then I see "Reason: Stopped"
      When I open the details for ISBN "9780451526342"
      And I add the book to my shelf as "Reading"
      And I save progress at "100" "Percent"
      Then I see "Saved position: 100%"
      When I open the details for ISBN "9780141439518"
      And I add the book to my shelf as "Want to read"
      And I follow the My Library link
      And I view my reading goal for 2023
      And I set my reading target to "1"
      Then my reading goal shows "1 of 1 book finished in 2023."
      When I view my library searching for "animal farm" with status "Reading" and sort "Title (A–Z)"
      Then my library results are "Animal Farm"
      And my reading goal shows "1 of 1 book finished in 2023."
      When I view my reading goal for 2024
      Then my reading goal shows "1 book finished in 2024. Set a target for this year."
      And my library results are "Animal Farm"
      When I set my reading target to "1"
      Then my reading goal shows "1 of 1 book finished in 2024."
      When I open the details for ISBN "9780441172719"
      And I change my shelf status to "Reading"
      Then I see "On your shelf: Reading"
      When I follow the My Library link
      And I view my reading goal for 2023
      Then my reading goal shows "0 of 1 book finished in 2023."
      When I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2024-02-01"
      Then I see "Completion date: 2024-02-01"
      When I follow the My Library link
      And I view my reading goal for 2024
      Then my reading goal shows "2 of 1 book finished in 2024."
      When I open "The Hobbit" from my shelf
      And I confirm removing the book from my shelf
      Then I see "Not on your shelf."
      When I follow the My Library link
      And I view my reading goal for 2024
      Then my reading goal shows "1 of 1 book finished in 2024."

    Scenario: Counting multiple finishes of the same book across two years
      Given I have a fresh reader account "reread-goal@mylibrary.local"
      And I am signed in as "reread-goal@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2023-12-31"
      And I log a Finished re-read dated "2024-01-01"
      And I log a Finished re-read dated "2024-02-01"
      And I log a Did Not Finish re-read at "40" "Pages" with reason "Paused this time"
      And I follow the My Library link
      Then my library results are "Dune"
      And my shelf lists "Dune" as "Did Not Finish"
      When I view my library searching for "" with status "Finished" and sort "Title (A–Z)"
      Then my library shows no matches
      When I view my reading goal for 2023
      Then my reading goal shows "1 book finished in 2023. Set a target for this year."
      When I view my reading goal for 2024
      And I set my reading target to "1"
      Then my reading goal shows "2 of 1 book finished in 2024."
      When I open the details for ISBN "9780441172719"
      And I confirm removing read "Earlier read: Finished — 2024-01-01"
      And I follow the My Library link
      And I view my reading goal for 2024
      Then my reading goal shows "1 of 1 book finished in 2024."
      When I open "Dune" from my shelf
      And I confirm removing the whole shelf entry after its history warning
      And I follow the My Library link
      And I view my reading goal for 2024
      Then my reading goal shows "0 of 1 book finished in 2024."
      When I view my reading goal for 2023
      Then my reading goal shows "0 books finished in 2023. Set a target for this year."

  Rule: A private tag selection combines with search and status without changing sort or goal progress
    Only the signed-in account's tags are offered. A bookmark restores that
    account's selection without containing the name. A foreign or unavailable
    selection reveals no name and shows no matches on a nonempty shelf. It can
    be cleared without clearing search, status, or sort.

    Scenario: Reopening a private tag bookmark as its owner and another account
      Given I have a fresh reader account "tag-bookmark@mylibrary.local"
      And I have a fresh librarian account "tag-bookmark-other@mylibrary.local"
      And I am signed in as "tag-bookmark@mylibrary.local"
      When I open the details for ISBN "9780451526342"
      And I add the book to my shelf as "Reading"
      And I submit tag "Private shortlist" using the keyboard
      And I open the details for ISBN "9780451524935"
      And I add the book to my shelf as "Reading"
      And I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2024-01-01"
      And I submit tag "Private shortlist" using the keyboard
      And I follow the My Library link
      And I view my library searching for "Orwell" with status "Reading" and sort "Recently updated"
      Then my library results are "1984, Animal Farm"
      When I restrict my library to tag "Private shortlist"
      Then my library results are "Animal Farm"
      When I bookmark the library and refresh the page
      Then the library controls show search "Orwell", status "Reading", and sort "Recently updated"
      And my library restores tag "Private shortlist" without its name in the bookmark
      When I view my reading goal for 2024
      Then my library results are "Animal Farm"
      And my reading goal shows "1 book finished in 2024. Set a target for this year."
      When I sign out
      And I return using the library bookmark
      Then I am taken to Sign in without seeing My Library
      When I sign in as the catalog account "tag-bookmark-other@mylibrary.local"
      And I open the details for ISBN "9780451526342"
      And I add the book to my shelf as "Reading"
      Then my private tags on this book are ""
      When I return using the library bookmark
      Then my library shows no matches
      And my library does not disclose tag "Private shortlist"
      When I clear just the library tag filter
      Then my library results are "Animal Farm"
      And the library still has search "Orwell", status "Reading", and sort "Recently updated"
