let extractedTables = [];

function formatToMarkdown(tables) {
  let markdown = '';
  
  tables.forEach((table, index) => {
    if (index > 0) {
      markdown += '\n\n';
    }
    
    markdown += `## ${table.heading}\n\n`;
    
    if (table.data.length > 0) {
      const headerRow = table.data[0];
      markdown += `| ${headerRow.join(' | ')} |\n`;
      markdown += `| ${headerRow.map(() => '---').join(' | ')} |\n`;
      
      for (let i = 1; i < table.data.length; i++) {
        markdown += `| ${table.data[i].join(' | ')} |\n`;
      }
    }
  });
  
  return markdown;
}

function downloadMarkdown() {
  if (extractedTables.length === 0) {
    return;
  }
  
  const markdown = formatToMarkdown(extractedTables);
  const blob = new Blob([markdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `tables-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function extractTables() {
  const statusDiv = document.getElementById('status');
  const downloadBtn = document.getElementById('downloadBtn');
  const previewDiv = document.getElementById('preview');
  
  statusDiv.textContent = 'Extracting tables...';
  statusDiv.className = 'status-loading';
  previewDiv.innerHTML = '';
  downloadBtn.disabled = true;
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'extractTables' });
    
    extractedTables = response.tables || [];
    
    if (extractedTables.length === 0) {
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status-warning';
    } else {
      statusDiv.textContent = `Extracted ${extractedTables.length} table(s).`;
      statusDiv.className = 'status-success';
      downloadBtn.disabled = false;
      
      extractedTables.forEach((table) => {
        const tableDiv = document.createElement('div');
        tableDiv.className = 'table-preview';
        tableDiv.innerHTML = `<strong>${table.heading}</strong> - ${table.data.length} row(s)`;
        previewDiv.appendChild(tableDiv);
      });
    }
  } catch (error) {
    statusDiv.textContent = 'Error: Please refresh the page and try again.';
    statusDiv.className = 'status-error';
    console.error('Extraction error:', error);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('extractBtn').addEventListener('click', extractTables);
  document.getElementById('downloadBtn').addEventListener('click', downloadMarkdown);
});
