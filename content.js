function findClosestHeading(table) {
  let current = table.previousElementSibling;
  
  while (current) {
    if (current.tagName && /^H[1-6]$/.test(current.tagName)) {
      return current;
    }
    current = current.previousElementSibling;
  }
  
  let parent = table.parentElement;
  while (parent && parent !== document.body) {
    let sibling = parent.previousElementSibling;
    while (sibling) {
      if (sibling.tagName && /^H[1-6]$/.test(sibling.tagName)) {
        return sibling;
      }
      sibling = sibling.previousElementSibling;
    }
    parent = parent.parentElement;
  }
  
  return null;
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

function extractTables() {
  const tables = [];
  const allTables = document.querySelectorAll('table');
  
  allTables.forEach((table) => {
    const heading = findClosestHeading(table);
    const tableData = extractTableData(table);
    
    if (tableData.length > 0) {
      tables.push({
        heading: heading ? heading.textContent.trim() : 'Untitled Table',
        data: tableData
      });
    }
  });
  
  return tables;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractTables') {
    const tables = extractTables();
    sendResponse({ tables: tables });
  }
});
