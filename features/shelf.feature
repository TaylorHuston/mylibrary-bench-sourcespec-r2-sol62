Feature: Personal reading shelf and progress
  Readers and librarians track their own books from the shared catalog.

  Rule: Each account has one private entry per book
    Entries are managed from book details. My Library lists the signed-in
    account's books and statuses and links back to those details.
    Removing an entry requires confirmation and does not remove the catalog book.

    Scenario: Adding, reopening, and removing a personal entry
      Given I am signed in as "reader1@mylibrary.local"
      When I follow the My Library link
      Then I see "Your shelf is empty."
      When I open the details for ISBN "9780441172719"
      And I add the book to my shelf as "Want to read"
      Then I see "On your shelf: Want to read"
      When I sign out
      And I sign in as the catalog account "reader1@mylibrary.local"
      And I follow the My Library link
      Then my shelf lists "Dune" as "Want to read"
      When I open "Dune" from my shelf
      And I cancel removing the book from my shelf
      Then I see "On your shelf: Want to read"
      When I confirm removing the book from my shelf
      Then I see "Not on your shelf."
      And I still see the title "Dune"
      When I follow the My Library link
      Then I see "Your shelf is empty."

    Scenario: A librarian cannot see or change another account's reading data
      Given I am signed in as "reader2@mylibrary.local"
      When I open the details for ISBN "9780141439518"
      And I mark the book Did Not Finish at "35" "Pages" with reason "Not for me"
      Then I see "Reason: Not for me"
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I follow the My Library link
      Then my shelf does not list "Pride and Prejudice"
      When I open the details for ISBN "9780141439518"
      Then I see "Not on your shelf."
      And I do not see "Reason: Not for me"
      When I add the book to my shelf as "Reading"
      Then I see "On your shelf: Reading"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I open the details for ISBN "9780141439518"
      Then I see "On your shelf: Did Not Finish"
      And I see "Stopped at: 35 pages"
      And I see "Reason: Not for me"

  Rule: Reading progress keeps only the latest position
    A reading entry accepts a whole page from zero through the listed page
    count, or a percentage from 0 through 100. Progress does not change status.

    Scenario: Updating position using pages and then percent
      Given I am signed in as "reader2@mylibrary.local"
      When I open the details for ISBN "9780140449136"
      And I add the book to my shelf as "Reading"
      And I save progress at "120" "Pages"
      Then I see "Saved position: 120 pages"
      When I save progress at "45.5" "Percent"
      Then I see "Saved position: 45.5%"
      When I refresh the page
      Then I see "Saved position: 45.5%"
      And I see "On your shelf: Reading"
      And I do not see "Saved position: 120 pages"

    Scenario: Correcting out-of-range progress on a narrow screen
      Given I am signed in as "reader2@mylibrary.local"
      And I am using a narrow screen
      When I open the details for ISBN "9780451526342"
      And I add the book to my shelf as "Reading"
      And I save progress at "80" "Pages"
      Then I see "Saved position: 80 pages"
      When I save progress at "129" "Pages"
      Then I see the shelf error "Enter a whole page from 0 through 128."
      And "Current position" still contains "129"
      And I see "Saved position: 80 pages"
      When I save progress at "128" "Pages" using the keyboard
      Then I see "Saved position: 128 pages"
      And the shelf controls fit the screen

  Rule: Finishing records a date and abandoning requires a stopping point and reason
    An omitted completion date defaults to today. Leaving Finished clears it.
    Did Not Finish accepts zero as a stopping point and requires a non-empty
    reason. Failed validation retains entered values and does not change status.
    Only a current Did Not Finish entry excludes its owner's rating for that book.
    Changing or removing a shelf entry does not change the rating or review itself.

    Scenario: Using an explicit completion date, reopening, and finishing today
      Given I am signed in as "reader2@mylibrary.local"
      When I open the details for ISBN "9780547928227"
      And I mark the book finished with date "2020-01-02"
      Then I see "Completion date: 2020-01-02"
      When I change my shelf status to "Reading"
      Then I see "On your shelf: Reading"
      And I do not see "Completion date: 2020-01-02"
      When I mark the book finished with no date
      Then I see today's completion date
      When I refresh the page
      Then I see today's completion date

    Scenario: Correcting missing DNF details and saving a zero stopping point
      Given I am signed in as "reader2@mylibrary.local"
      When I open the details for ISBN "9780141439556"
      And I add the book to my shelf as "Reading"
      And I mark the book Did Not Finish at "" "Percent" with reason "Not for me"
      Then I see the shelf error "Enter a percentage from 0 through 100."
      And "Reason for Did Not Finish" still contains "Not for me"
      And I see "On your shelf: Reading"
      When I mark the book Did Not Finish at "0" "Percent" with reason "   "
      Then I see the shelf error "Enter a reason for Did Not Finish."
      And "Stopping point" still contains "0"
      And I see "On your shelf: Reading"
      When I mark the book Did Not Finish at "0" "Percent" with reason "Not for me"
      Then I see "On your shelf: Did Not Finish"
      And I see "Stopped at: 0%"
      And I see "Reason: Not for me"

  Rule: Tags are private to the owner of a saved shelf entry
    Either role can use several tags on any saved book and reuse them across
    their own books. Trim names, reject blanks, and ignore case for duplicates.
    Status changes keep tags. Removing an entry clears only its assignments.
    Nobody else, including a librarian, can see or change the owner's tags.

    Scenario: Correcting, reusing, and removing private tags
      Given I have a fresh reader account "shelf-tags@mylibrary.local"
      And I am signed in as "shelf-tags@mylibrary.local"
      And I am using a narrow screen
      When I open the details for ISBN "9780441172719"
      Then I see "Not on your shelf."
      And I cannot tag this book until it is on my shelf
      When I add the book to my shelf as "Reading"
      And I submit tag "   " using the keyboard
      Then I see "Enter a tag name."
      When I submit tag "  For book club  " using the keyboard
      Then my private tags on this book are "For book club"
      When I submit tag "FOR BOOK CLUB" using the keyboard
      And I submit tag "Reread" using the keyboard
      And I save progress at "20" "Pages"
      And I change my shelf status to "Want to read"
      Then my private tags on this book are "For book club, Reread"
      And the tag controls fit the screen
      When I open the details for ISBN "9780140449136"
      And I add the book to my shelf as "Want to read"
      And I submit tag "for book club" using the keyboard
      Then my private tags on this book are "For book club"
      When I sign out
      And I sign in as the catalog account "shelf-tags@mylibrary.local"
      And I open the details for ISBN "9780441172719"
      And I remove my tag "For book club"
      Then my private tags on this book are "Reread"
      When I confirm removing the book from my shelf
      And I add the book to my shelf as "Want to read"
      Then my private tags on this book are ""
      When I open the details for ISBN "9780140449136"
      Then my private tags on this book are "For book club"
