if (!window.table2MD_headingCache) {
  window.table2MD_headingCache = null;
}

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
  if (!window.table2MD_headingCache) {
    window.table2MD_headingCache = buildHeadingCache();
  }

  const tablePos = getNodePosition(table);
  let closestHeading = null;
  let closestDistance = Infinity;

  for (const heading of window.table2MD_headingCache) {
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

if (!window.table2MD_cachedTables) {
  window.table2MD_cachedTables = [];
}
if (!window.table2MD_highlightDebounceTimeout) {
  window.table2MD_highlightDebounceTimeout = null;
}

function debounceHighlight(callback, tableId, delay = 500) {
  if (window.table2MD_highlightDebounceTimeout) {
    clearTimeout(window.table2MD_highlightDebounceTimeout);
  }

  window.table2MD_highlightDebounceTimeout = setTimeout(() => {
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

  window.table2MD_cachedTables = Array.from(allTables);
  window.table2MD_headingCache = null;
  return tables;
}

function highlightTable(tableId) {
  const table = window.table2MD_cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.style.outline = '3px solid #ffeb3b';
    table.style.outlineOffset = '2px';
    table.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function unhighlightTable(tableId) {
  const table = window.table2MD_cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.style.outline = '';
    table.style.outlineOffset = '';
    table.classList.remove('table2md-flash');
    table.style.animation = '';
    table.style.boxShadow = '';
  }
}

function flashTable(tableId) {
  const table = window.table2MD_cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.classList.remove('table2md-flash');
    void table.offsetWidth;
    table.classList.add('table2md-flash');
    table.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function unflashTable(tableId) {
  const table = window.table2MD_cachedTables[tableId] || document.querySelectorAll('table')[tableId];
  
  if (table) {
    table.classList.remove('table2md-flash');
  }
}

function clearAllHighlights() {
  const allTables = window.table2MD_cachedTables.length > 0 ? window.table2MD_cachedTables : document.querySelectorAll('table');
  allTables.forEach(table => {
    table.style.outline = '';
    table.style.outlineOffset = '';
    table.classList.remove('table2md-flash');
    table.style.animation = '';
    table.style.boxShadow = '';
  });
}

function injectFlashStyles() {
  if (document.getElementById('table2md-flash-styles')) return;
  
  const style = document.createElement('style');
  style.id = 'table2md-flash-styles';
  style.textContent = `
    @keyframes table2md-flash-animation {
      0%, 100% {
        outline: 3px solid #ffeb3b;
        outline-offset: 2px;
        box-shadow: 0 0 0 0 rgba(255, 235, 59, 0.4);
        background-color: transparent;
      }
      50% {
        outline: 4px solid #ffc107;
        outline-offset: 4px;
        box-shadow: 0 0 20px 5px rgba(255, 193, 7, 0.3);
        background-color: rgba(255, 235, 59, 0.2);
      }
    }
    .table2md-flash {
      animation: table2md-flash-animation 1s ease-in-out;
    }
  `;
  document.head.appendChild(style);
}

injectFlashStyles();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'ping') {
    sendResponse({ status: 'ok' });
    return true;
  }

  if (request.action === 'extractTables') {
    const tables = extractTables();
    sendResponse({ tables: tables });
  }

  if (request.action === 'flashTable') {
    debounceHighlight(flashTable, request.tableId);
  }

  if (request.action === 'unflashTable') {
    debounceHighlight(unflashTable, request.tableId);
  }

  if (request.action === 'clearAllHighlights') {
    clearAllHighlights();
  }
  // keep the message channel open in case callers expect async responses
  return true;
});
