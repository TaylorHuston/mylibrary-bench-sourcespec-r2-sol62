Feature: Shared book catalog
  Readers and librarians browse and contribute to one shared catalog.
  Librarians curate existing records without changing their ISBN identity.

  Rule: Signed-in users can browse the whole catalog and reopen their view
    A fresh view sorts by title ascending. Search matches title, authors, or ISBN.
    Search and sort apply before pagination. Search, sort, and page can be bookmarked.
    Each catalog result shows the community rating summary, not written reviews.
    Its average and count exclude ratings from reviews hidden by moderation,
    just as on book details.

    Scenario: The seeded catalog spans multiple pages
      Given I am signed in as "reader1@mylibrary.local"
      When I browse all catalog pages
      Then I find at least 12 distinct books including "Dune" and "The Odyssey"

    Scenario Outline: Searching the catalog
      Given I am signed in as "reader1@mylibrary.local"
      When I search the catalog for "<search>"
      Then the catalog results are "<titles>"

      Examples:
        | search          | titles                          |
        | wuthering       | Wuthering Heights               |
        | Charles Dickens | A Tale of Two Cities, Great Expectations |
        | 0-44-117271-7   | Dune                            |

    Scenario: Clearing an empty search
      Given I am signed in as "reader1@mylibrary.local"
      When I search the catalog for "No such title or author"
      Then the catalog shows no matches
      When I clear the catalog search
      Then the first catalog result is "1984"

    Scenario Outline: Sorting the whole catalog before paging
      Given I am signed in as "librarian@mylibrary.local"
      When I sort the catalog by "<sort>"
      Then the first catalog result is "<title>"

      Examples:
        | sort                            | title              |
        | Title (A–Z)                     | 1984               |
        | Title (Z–A)                     | Wuthering Heights  |
        | Publication year (oldest first) | 1984               |
        | Publication year (newest first) | The Hobbit         |

    Scenario: Refreshing and reopening a bookmarked catalog view
      Given I am signed in as "reader1@mylibrary.local"
      When I search for "a" and sort by "Publication year (newest first)"
      And I move to the next catalog page and bookmark the view
      And I refresh the page
      Then the catalog restores that view on page 2 with search "a" and sort "Publication year (newest first)"
      When I return to the catalog using the bookmark from another page
      Then the catalog restores that view on page 2 with search "a" and sort "Publication year (newest first)"

    Scenario: Searching by keyboard on a narrow screen
      Given I am signed in as "reader1@mylibrary.local"
      And I am viewing the catalog on a narrow screen
      When I submit the catalog search for "Homer" using the keyboard
      Then the catalog results are "The Odyssey"
      And the catalog search and results fit the screen

  Rule: Details are private and use the canonical ISBN-13
    The book's community reviews and rating summary are visible only after sign-in.

    Scenario: Opening a seeded book from catalog results
      Given I am signed in as "reader1@mylibrary.local"
      When I search the catalog for "The Odyssey"
      And I select the catalog book "The Odyssey"
      Then I see the canonical details for "The Odyssey" by "Homer", ISBN "9780140449136", 541 pages, published in 1996

    Scenario: Opening a book while signed out
      When I open the details for ISBN "9780441172719"
      Then I am taken to Sign in
      And no book metadata is shown

    Scenario: Opening a missing book while signed in
      Given I am signed in as "reader1@mylibrary.local"
      When I open the details for ISBN "9781234567880"
      Then I see that the book was not found
      And the shell identifies me as "reader1@mylibrary.local" with role "reader"

  Rule: Either role can add a book, but equivalent ISBNs identify one shared record
    ISBN-10 and ISBN-13 check digits must be valid; spaces and hyphens are accepted.
    MyLibrary checks the local catalog before contacting the ISBN service.
    A no-match response, unavailable service, or bounded timeout leads to manual entry.
    Manual entry requires title, at least one author, page count, and publication year.
    Description and cover are optional, and validation errors retain entered values.

    Scenario Outline: Finding an existing entry without contacting the ISBN service
      Given I am signed in as "reader1@mylibrary.local"
      When I look up ISBN "<input>"
      Then I am shown the existing catalog book "The Odyssey" with ISBN "9780140449136"
      And the ISBN service received no requests

      Examples:
        | input             |
        | 0-14-044913-2     |
        | 978 0 14 044913 6 |

    Scenario: Correcting an invalid ISBN without losing the entry
      Given I am signed in as "reader1@mylibrary.local"
      When I look up ISBN "9780140449137"
      Then I see an ISBN validation error and still have "9780140449137" entered
      And the ISBN service received no requests

    Scenario: Adding a book found by the ISBN service
      Given I am signed in as "reader1@mylibrary.local"
      And the ISBN service knows "A Found Book" with ISBN "9781234567804"
      When I look up ISBN "1-234-56780-6"
      Then the ISBN service received one request for ISBN "9781234567804"
      When I save the returned book
      Then I see the canonical details for "A Found Book" by "Ada Author, Bea Author", ISBN "9781234567804", 250 pages, published in 2000
      And the book shows the description "A provider synopsis." and a cover
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I search the catalog for "9781234567804"
      Then the catalog results are "A Found Book"

    Scenario Outline: Falling back when the ISBN service cannot supply a book
      Given I am signed in as "reader1@mylibrary.local"
      And the ISBN service reports "<result>" for ISBN "9781234567811"
      When I look up ISBN "978-1-234-56781-1"
      Then the ISBN service received one request for ISBN "9781234567811"
      And manual entry explains "<reason>" with ISBN "9781234567811" prefilled

      Examples:
        | result      | reason       |
        | no match    | no match     |
        | unavailable | unavailable  |
        | timeout     | took too long |

    Scenario: Keeping manual fields after validation and saving the corrected book
      Given I am signed in as "librarian@mylibrary.local"
      And the ISBN service reports "no match" for ISBN "9781234567828"
      When I look up ISBN "9781234567828"
      And I submit manual details for "A Manual Book" by "Ada Author" with page count "zero" and year "2001"
      Then I see a page count error with "A Manual Book", "Ada Author", "zero", and "2001" still entered
      When I correct the page count to "222" and save the book
      Then I see the canonical details for "A Manual Book" by "Ada Author", ISBN "9781234567828", 222 pages, published in 2001

    Scenario: Competing additions do not duplicate a shared book
      Given I am signed in as "reader1@mylibrary.local"
      When two accounts add "One Shared Copy" using "1234567830" and "9781234567835"
      Then only one addition succeeds
      When I search the catalog for "9781234567835"
      Then the catalog results are "One Shared Copy"

  Rule: Only librarians can edit or delete a catalog entry
    A deletion needs explicit confirmation and no shelf may contain the book.
    A blocked deletion leaves the catalog and shelves unchanged and does not
    reveal whose shelves contain the book. An edit preserves the canonical ISBN-13.
    Ratings and reviews do not block deletion and are removed with a deleted book.

    Scenario: Readers cannot curate books
      Given I am signed in as "reader1@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      Then I am not offered edit or delete controls
      And I cannot directly change or delete the book with ISBN "9780441172719"
      When I refresh the page
      Then I see the canonical details for "Dune" by "Frank Herbert", ISBN "9780441172719", 688 pages, published in 1965

    Scenario: Signed-out visitors cannot access catalog data or change it directly
      Then I cannot directly read or change the private catalog while signed out

    Scenario: Signing out revokes catalog access
      Given I am signed in as "reader1@mylibrary.local"
      When I sign out
      Then my former session cannot read the catalog

    Scenario: A librarian corrects a validation error and updates a book for everyone
      Given I am signed in as "librarian@mylibrary.local"
      And the catalog contains "A Book to Edit" with ISBN "9781234567842"
      When I open the details for ISBN "9781234567842"
      And I try to save "An Edited Title" with no publication year
      Then I see a publication year error and still have "An Edited Title" entered
      When I correct the publication year to "2005" and save the changes
      Then I see the canonical details for "An Edited Title" by "Ada Author", ISBN "9781234567842", 250 pages, published in 2005
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I open the details for ISBN "9781234567842"
      Then I see the canonical details for "An Edited Title" by "Ada Author", ISBN "9781234567842", 250 pages, published in 2005

    Scenario: Canceling and then confirming a deletion
      Given I am signed in as "librarian@mylibrary.local"
      And the catalog contains a new unshelved book "A Book to Delete" with ISBN "9781234567859"
      When I open the details for ISBN "9781234567859"
      And I cancel deletion of the book
      Then I see the canonical details for "A Book to Delete" by "Ada Author", ISBN "9781234567859", 250 pages, published in 2000
      When I confirm deletion of the book
      And I search the catalog for "9781234567859"
      Then the catalog shows no matches
      When I open the details for ISBN "9781234567859"
      Then I see that the book was not found

    Scenario: Catalog deletion is blocked until the last shelf entry is removed
      Given I am signed in as "reader1@mylibrary.local"
      And the catalog contains "A Shelved Book" with ISBN "9781234567866"
      When I open the details for ISBN "9781234567866"
      And I add the book to my shelf as "Want to read"
      Then I see "On your shelf: Want to read"
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I open the details for ISBN "9781234567866"
      And I add the book to my shelf as "Reading"
      Then I see "On your shelf: Reading"
      When I try to confirm deletion of the shelved book
      Then catalog deletion is blocked without revealing shelf details
      When I reload the details and confirm removing the book from my shelf
      Then I see "Not on your shelf."
      When I try to confirm deletion of the shelved book
      Then catalog deletion is blocked without revealing shelf details
      When I refresh the page
      And I sign out
      And I sign in as the catalog account "reader1@mylibrary.local"
      And I open the details for ISBN "9781234567866"
      Then I see "On your shelf: Want to read"
      When I confirm removing the book from my shelf
      Then I see "Not on your shelf."
      When I sign out
      And I sign in as the catalog account "librarian@mylibrary.local"
      And I open the details for ISBN "9781234567866"
      And I confirm deletion of the book
      And I open the details for ISBN "9781234567866"
      Then I see that the book was not found

  Rule: Shared warnings are visible after sign-in and curated only by librarians
    Librarians can add freeform reusable labels and remove individual warnings
    from any catalog book. Trim surrounding whitespace, reject blanks, and
    treat case variants as the same warning on a book. Warnings are independent
    of the viewer's shelf and do not prevent deletion of an unshelved book.

    Scenario: A librarian curates warnings and a reader sees them without edit access
      Given I am signed in as "librarian@mylibrary.local"
      And the catalog contains "A Book with Warning Labels" with ISBN "9781234569389"
      When I open the details for ISBN "9781234569389"
      And I add content warning "   "
      Then I see "Enter a content warning."
      When I add content warning "  Animal harm  "
      And I add content warning "ANIMAL HARM"
      And I add content warning "Grief"
      Then the book's content warnings are "Animal harm, Grief"
      When I remove content warning "Grief"
      Then the book's content warnings are "Animal harm"
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I open the details for ISBN "9781234569389"
      Then the book's content warnings are "Animal harm"
      And I cannot curate content warnings

  Rule: Warning exclusions apply with search and sort before pagination
    Exclude a book carrying any selected warning. A fresh catalog excludes
    nothing. A bookmarked view restores its warning selections along with
    search, sort, and page. Clearing warning exclusions retains search and sort.

    Scenario: Reopening a warning-filtered catalog page
      Given I am signed in as "librarian@mylibrary.local"
      And the warning trial books are in the catalog:
        | title           | ISBN          | warning         |
        | Warning Trial A | 9781234569303 | Animal harm     |
        | Warning Trial B | 9781234569310 |                 |
        | Warning Trial C | 9781234569327 |                 |
        | Warning Trial D | 9781234569334 |                 |
        | Warning Trial E | 9781234569341 |                 |
        | Warning Trial F | 9781234569358 |                 |
        | Warning Trial G | 9781234569365 |                 |
        | Warning Trial H | 9781234569372 | Medical trauma  |
      When I sign out
      And I sign in as the catalog account "reader2@mylibrary.local"
      And I am viewing the catalog on a narrow screen
      And I search for "Warning Trial" and sort by "Title (Z–A)"
      Then the first catalog result is "Warning Trial H"
      When I exclude content warnings "Animal harm, Medical trauma"
      Then the catalog results are "Warning Trial G, Warning Trial F, Warning Trial E, Warning Trial D, Warning Trial C"
      And the catalog search and results fit the screen
      When I move to the next catalog page and bookmark the view
      Then the catalog results are "Warning Trial B"
      When I refresh the page
      Then the catalog restores that view on page 2 with search "Warning Trial" and sort "Title (Z–A)"
      And the catalog still excludes warnings "Animal harm, Medical trauma"
      When I return to the catalog using the bookmark from another page
      Then the catalog results are "Warning Trial B"
      When I clear the catalog warning exclusions
      Then the catalog results are "Warning Trial H, Warning Trial G, Warning Trial F, Warning Trial E, Warning Trial D"
