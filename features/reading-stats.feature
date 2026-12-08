Feature: Yearly reading stats
  Readers and librarians can review their own finished and abandoned reads by calendar year.

  Rule: A bookmark selects a year without sharing anyone's stats
    My Library links to Reading Stats. The default is the same current calendar
    year as the annual goal. Selecting a year is independent of library filters
    and goal targets. Loading errors do not look like a year with zero results.

    Scenario: Reopening a stats bookmark on a narrow screen and in another account
      Given I have a fresh reader account "stats-bookmark@mylibrary.local"
      And I have a fresh librarian account "stats-other@mylibrary.local"
      And I am signed in as "stats-bookmark@mylibrary.local"
      And I am using a narrow screen
      When I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2024-12-31"
      And I follow the My Library link
      And I view my library searching for "no matching title" with status "Reading" and sort "Title (A–Z)"
      And I follow the Reading Stats link
      Then reading stats default to the current year
      And the stats year controls fit the screen
      When I select stats year 2024 using the keyboard
      And I bookmark my reading stats and refresh
      Then my stats for 2024 show 1 finishes, 688 finished pages, and rating "No rated finishes"
      When I sign out
      And I return to my reading stats bookmark
      Then I am taken to Sign in without seeing Reading Stats
      When I sign in as the catalog account "stats-other@mylibrary.local"
      And I return to my reading stats bookmark
      Then my stats for 2024 show 0 finishes, 0 finished pages, and rating "No rated finishes"
      And my Did Not Finish stats for 2024 show 0 attempts and 0 pages

    Scenario: A failed load does not show empty totals
      Given I have a fresh reader account "stats-error@mylibrary.local"
      And I am signed in as "stats-error@mylibrary.local"
      And reading stats are temporarily unavailable
      When I follow the My Library link
      And I follow the Reading Stats link
      Then reading stats show a load error instead of totals
      When reading stats are available again
      And I select stats year 2024 using the keyboard
      Then my stats for 2024 show 0 finishes, 0 finished pages, and rating "No rated finishes"

  Rule: Finished totals count each finish, but the rating average counts each rated book once
    Retained finishes count in their saved completion year, whether current or
    earlier. Each contributes its current full catalog page count. Use only the
    owner's current saved ratings, including ratings hidden from the community,
    once per distinct rated book finished in the year. Exclude unrated books from
    the average. Round to two decimal places, with halves rounded up. If no
    rated finishes exist, display that instead of a zero-star rating.

    Scenario: Two finishes of one book add pages twice but its rating only once
      Given I have a fresh reader account "stats-finishes@mylibrary.local"
      And I am signed in as "stats-finishes@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I mark the book finished with date "2024-01-01"
      And I log a Finished re-read dated "2024-12-31"
      And I submit a rating of "4.25" with review ""
      And I open the details for ISBN "9780140449136"
      And I mark the book finished with date "2024-02-01"
      And I submit a rating of "3.00" with review ""
      And I open the details for ISBN "9780547928227"
      And I mark the book finished with date "2024-03-01"
      And I submit a rating of "" with review "No stars yet"
      And I follow the My Library link
      And I follow the Reading Stats link
      And I select stats year 2024 using the keyboard
      Then my stats for 2024 show 4 finishes, 2237 finished pages, and rating "3.63 out of 5"
      When I select stats year 2023 using the keyboard
      Then my stats for 2023 show 0 finishes, 0 finished pages, and rating "No rated finishes"

  Rule: Did Not Finish totals count attempts by stop year and are separate from finished totals
    Each retained Did Not Finish read counts in the year it was marked Did Not
    Finish, not the year it was edited, restarted, or later finished on a new
    attempt. A stopping point in pages is used as saved. A percentage uses the
    book's current catalog page count and each result is rounded to whole pages,
    with halves rounded up. Zero is valid. Undated attempts stay in private read
    history; they are disclosed as excluded from yearly totals, not assigned a
    guessed year. Reading and Want to read do not count for either summary.

    Scenario: Finishing a fresh attempt does not erase an earlier stop
      Given I have a fresh reader account "stats-restart@mylibrary.local"
      And I am signed in as "stats-restart@mylibrary.local"
      And I am using a narrow screen
      And the catalog contains "A Book To Try Again" with ISBN "9781234569402"
      When I open the details for ISBN "9781234569402"
      And I mark the book Did Not Finish at "40" "Pages" with reason "Stopping for now"
      And I submit a rating of "4.00" with review "Giving it another chance."
      Then I see the written review "Giving it another chance." by "stats-restart@mylibrary.local"
      And the book's rating summary is "Unrated — 0 ratings"
      When I choose Start Reading Again using the keyboard
      Then I see "On your shelf: Reading"
      And "Current position" still contains ""
      And the book's rating summary is "Unrated — 0 ratings"
      And I see the written review "Giving it another chance." by "stats-restart@mylibrary.local"
      When I save progress at "100" "Percent"
      Then I see "Saved position: 100%"
      When I follow the Catalog link
      And I search the catalog for "9781234569402"
      Then the catalog result for "A Book To Try Again" shows "Unrated — 0 ratings"
      When I follow the My Library link
      And I follow the Reading Stats link
      Then this year's stats show 0 finishes, 0 finished pages, and rating "No rated finishes"
      And this year's Did Not Finish stats show 1 attempts and 40 pages
      When I open the details for ISBN "9781234569402"
      And I mark the book finished with no date
      Then I see today's completion date
      And the book's rating summary is "4.00 out of 5 — 1 rating"
      When I follow the Catalog link
      And I search the catalog for "9781234569402"
      Then the catalog result for "A Book To Try Again" shows "4.00 out of 5 — 1 rating"
      When I select the catalog book "A Book To Try Again"
      And I refresh the page
      Then I see today's completion date
      And my earlier Did Not Finish read is stopped at "40 pages" with reason "Stopping for now"
      When I open the details for ISBN "9780140449136"
      And I mark the book Did Not Finish at "50" "Percent" with reason "Stopped halfway"
      And I submit a rating of "1.00" with review ""
      And I open the details for ISBN "9780451526342"
      And I mark the book Did Not Finish at "0" "Pages" with reason "Not now"
      And I follow the My Library link
      And I follow the Reading Stats link
      Then this year's stats show 1 finishes, 250 finished pages, and rating "4.00 out of 5"
      And this year's Did Not Finish stats show 3 attempts and 311 pages
      When I open the details for ISBN "9781234569402"
      And I confirm removing read "Earlier read: Did Not Finish — stopped at 40 pages. Reason: Stopping for now"
      And I follow the My Library link
      And I follow the Reading Stats link
      Then this year's stats show 1 finishes, 250 finished pages, and rating "4.00 out of 5"
      And this year's Did Not Finish stats show 2 attempts and 271 pages

    Scenario: An undated stop stays in history without counting for a year
      Given I have a fresh reader account "stats-legacy@mylibrary.local"
      And "stats-legacy@mylibrary.local" has an undated Did Not Finish read of ISBN "9780441172719" at 35 pages with reason "An older stop"
      And I am signed in as "stats-legacy@mylibrary.local"
      When I open the details for ISBN "9780441172719"
      And I choose Start Reading Again using the keyboard
      Then my earlier Did Not Finish read is stopped at "35 pages" with reason "An older stop"
      When I follow the My Library link
      And I follow the Reading Stats link
      Then this year's Did Not Finish stats show 0 attempts and 0 pages
      And reading stats explain that undated attempts are not included
