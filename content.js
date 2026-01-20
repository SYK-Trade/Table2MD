let headingCache = null;

function buildHeadingCache() {
  const allHeadings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
  const cache = [];

  allHeadings.forEach(heading => {
    cache.push({
      element: heading,
      position: getNodePosition(heading)
    });
  });

  return cache;
}

function findClosestHeading(table) {
  if (!headingCache) {
    headingCache = buildHeadingCache();
  }

  const tablePos = getNodePosition(table);
  let closestHeading = null;
  let closestDistance = Infinity;

  for (const heading of headingCache) {
    if (table.contains(heading.element)) {
      continue;
    }

    if (heading.element.contains(table)) {
      return heading.element;
    }

    if (heading.position < tablePos) {
      const distance = tablePos - heading.position;
      if (distance < closestDistance) {
        closestDistance = distance;
        closestHeading = heading.element;
      }
    }
  }

  return closestHeading;
}

function getNodePosition(node) {
  let position = 0;
  let current = node;
  
  while (current) {
    let sibling = current.previousSibling;
    while (sibling) {
      position += countDescendants(sibling) + 1;
      sibling = sibling.previousSibling;
    }
    current = current.parentNode;
  }
  
  return position;
}

function countDescendants(node) {
  if (!node.childNodes || node.childNodes.length === 0) {
    return 0;
  }
  let count = node.childNodes.length;
  for (const child of node.childNodes) {
    count += countDescendants(child);
  }
  return count;
}

function extractTableData(table) {
  const rows = [];
  const tableRows = table.querySelectorAll('tr');
  
  tableRows.forEach((row) => {
    const cells = [];
    const tableCells = row.querySelectorAll('td, th');
    
    tableCells.forEach((cell) => {
      cells.push(cell.textContent.trim());
    });
    
    if (cells.length > 0) {
      rows.push(cells);
    }
  });
  
  return rows;
}

let cachedTables = [];
let highlightDebounceTimeout = null;

function debounceHighlight(callback, tableId, delay = 500) {
  if (highlightDebounceTimeout) {
    clearTimeout(highlightDebounceTimeout);
  }

  highlightDebounceTimeout = setTimeout(() => {
    callback(tableId);
  }, delay);
}

function extractTables() {
  const tables = [];
  const allTables = document.querySelectorAll('table');

  allTables.forEach((table, index) => {
    const heading = findClosestHeading(table);
    const tableData = extractTableData(table);

    if (tableData.length > 0) {
      table.dataset.tableId = index;
      tables.push({
        id: index,
        heading: heading ? heading.textContent.trim() : 'Untitled Table',
        data: tableData
      });
    }
  });

  cachedTables = Array.from(allTables);
  headingCache = null;
  return tables;
}

function highlightTable(tableId) {
  const table = cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.style.outline = '3px solid #ffeb3b';
    table.style.outlineOffset = '2px';
    table.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function unhighlightTable(tableId) {
  const table = cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.style.outline = '';
    table.style.outlineOffset = '';
  }
}

function clearAllHighlights() {
  const allTables = cachedTables.length > 0 ? cachedTables : document.querySelectorAll('table');
  allTables.forEach(table => {
    table.style.outline = '';
    table.style.outlineOffset = '';
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'ping') {
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'extractTables') {
    const tables = extractTables();
    sendResponse({ tables: tables });
  }

  if (request.action === 'highlightTable') {
    debounceHighlight(highlightTable, request.tableId);
  }

  if (request.action === 'unhighlightTable') {
    debounceHighlight(unhighlightTable, request.tableId);
  }

  if (request.action === 'clearAllHighlights') {
    clearAllHighlights();
  }
  // keep the message channel open in case callers expect async responses
  return true;
});
