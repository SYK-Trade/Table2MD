Create a chrome extension that extracts tables and their respective headings from the opened webpage and exports the data to a single markdown file.

# Version: 1.0

## Data to be extracted:
1. Table headings
2. table data

## Core logic for the extension:
1. Look for Tables in the DOM
2. Check if each table has its own heading anywhere above it in the DOM hierarchy. There should not be any heading shared between two tables. Only the closest heading above the table should be considered. Headings can be of any level (h1, h2, h3, h4).
3. Extract the pairs of headings and their respective tables.
4. Format the extracted data into markdown format.
5. Provide an option to download the formatted markdown file.


# Version: 1.1
## Fixes:
1. Improve Heading detection logic: With current logic, no table is getting its heading detected.
2. Markdown file naming: Use the webpage title as the markdown file name instead of a generic name.


# Version: 1.2
## Improvements:
1. Add support for Table selection:
- Allow the user to select which tables they want to export via a popup interface.
- Highlight selected tables on the webpage for better visibility.
- The table which is hovered over in the popup should be highlighted and focused on the webpage.

# Version: 1.3
## New Features:
1. Ability to save preferences for future exports:
- Allow users to save their table selection preferences.
- Save preferences based on domain (not URL), for example, "example.com", so that when the user visits the same domain again, their previous preferences are automatically applied.
- Allow users to opt-in or opt-out of saving preferences for each domain using toggle in the popup interface.
2. Implement Debounce Mechanism:
- Use a debounce mechanism to optimize the performance of table highlighting when users hover over different tables in the popup interface.
- Set the debounce delay to 500 milliseconds to balance responsiveness and performance.