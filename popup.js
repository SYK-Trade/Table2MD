let extractedTables = [];
let pageTitle = '';
let selectedTables = new Set();

function sendMessageToTab(tabId, message, timeout = 2000) {
  return new Promise((resolve, reject) => {
    let timer;
    try {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (timer) clearTimeout(timer);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      reject(err);
    }
    // optional timeout
    if (timeout > 0) {
      timer = setTimeout(() => reject(new Error('sendMessage timeout')), timeout);
    }
  });
}

async function ensureContentScript(tabId) {
  const tryPing = async () => {
    await sendMessageToTab(tabId, { action: 'ping' }, 800);
    return true;
  };

  const hasListener = await tryPing().catch(() => false);
  if (hasListener) {
    return true;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
  } catch (err) {
    // ignore; we'll re-ping below
  }

  await new Promise(resolve => setTimeout(resolve, 300));
  return await tryPing().catch(() => false);
}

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
  if (selectedTables.size === 0) {
    return;
  }
  
  const selectedTablesData = extractedTables.filter(table => selectedTables.has(table.id));
  const markdown = formatToMarkdown(selectedTablesData);
  const blob = new Blob([markdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  
  const sanitizedName = pageTitle.replace(/[<>:"/\\|?*]/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 200);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizedName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function extractTables() {
  const statusDiv = document.getElementById('status');
  const downloadBtn = document.getElementById('downloadBtn');
  const previewDiv = document.getElementById('preview');
  const selectAllContainer = document.querySelector('.select-all-container');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  
  statusDiv.textContent = 'Extracting tables...';
  statusDiv.className = 'status-loading';
  previewDiv.innerHTML = '';
  downloadBtn.disabled = true;
  selectedTables.clear();
  selectAllContainer.style.display = 'none';
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pageTitle = tab.title || 'tables';
    
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://') || tab.url.startsWith('edge://')) {
      throw new Error('Cannot extract tables from browser pages');
    }
    
    const ready = await ensureContentScript(tab.id);
    if (!ready) {
      throw new Error('Content script not available');
    }
    
    let response;
    try {
      response = await sendMessageToTab(tab.id, { action: 'extractTables' });
    } catch (err) {
      const msg = (err && err.message) ? err.message : '';
      if (msg.includes('Receiving end does not exist') || msg.includes('Could not establish connection') || msg.includes('sendMessage timeout')) {
        const retryReady = await ensureContentScript(tab.id);
        if (!retryReady) {
          throw err;
        }
        response = await sendMessageToTab(tab.id, { action: 'extractTables' }).catch(() => ({ tables: [] }));
      } else {
        throw err;
      }
    }
    
    extractedTables = response.tables || [];
    
    if (extractedTables.length === 0) {
      statusDiv.textContent = 'No tables found on this page.';
      statusDiv.className = 'status-warning';
    } else {
      statusDiv.textContent = `Extracted ${extractedTables.length} table(s).`;
      statusDiv.className = 'status-success';
      downloadBtn.disabled = false;
      selectAllContainer.style.display = 'block';
      
      extractedTables.forEach((table) => {
        const tableDiv = document.createElement('div');
        tableDiv.className = 'table-preview';
        tableDiv.dataset.tableId = table.id;
        
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'table-checkbox';
        checkbox.checked = true;
        checkbox.dataset.tableId = table.id;
        
        checkbox.addEventListener('change', (e) => {
          if (e.target.checked) {
            selectedTables.add(table.id);
          } else {
            selectedTables.delete(table.id);
          }
          updateSelectAllCheckbox();
        });
        
        const label = document.createElement('label');
        label.className = 'checkbox-label';
        label.textContent = `<strong>${table.heading}</strong> - ${table.data.length} row(s)`;
        
        tableDiv.appendChild(checkbox);
        tableDiv.appendChild(label);
        
        tableDiv.addEventListener('mouseenter', () => {
          sendMessageToTab(tab.id, { action: 'highlightTable', tableId: table.id }).catch(() => {});
        });
        
        tableDiv.addEventListener('mouseleave', () => {
          sendMessageToTab(tab.id, { action: 'unhighlightTable', tableId: table.id }).catch(() => {});
        });
        
        previewDiv.appendChild(tableDiv);
        selectedTables.add(table.id);
      });
      
      selectAllCheckbox.checked = true;
    }
  } catch (error) {
    statusDiv.textContent = 'Error: Please refresh the page and try again.';
    statusDiv.className = 'status-error';
    console.error('Extraction error:', error);
  }
}

function updateSelectAllCheckbox() {
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const checkboxes = document.querySelectorAll('.table-checkbox');
  
  if (checkboxes.length === 0) {
    selectAllCheckbox.checked = false;
    return;
  }
  
  const allChecked = Array.from(checkboxes).every(cb => cb.checked);
  selectAllCheckbox.checked = allChecked;
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('extractBtn').addEventListener('click', extractTables);
  document.getElementById('downloadBtn').addEventListener('click', downloadMarkdown);
  
  document.getElementById('selectAllCheckbox').addEventListener('change', (e) => {
    const checkboxes = document.querySelectorAll('.table-checkbox');
    const checked = e.target.checked;
    
    checkboxes.forEach(checkbox => {
      const tableId = parseInt(checkbox.dataset.tableId);
      checkbox.checked = checked;
      if (checked) {
        selectedTables.add(tableId);
      } else {
        selectedTables.delete(tableId);
      }
    });
  });
});
