
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
const document = dom.window.document;

document.body.innerHTML = `
  <table>
    <tr><td><Test></td><td>"Quote"</td></tr>
    <tr><td>Amp&amp;</td><td>'apos'</td></tr>
  </table>
`;

const table = document.querySelector('table');
const cells = table.querySelectorAll('td');

cells.forEach((cell, i) => {
  console.log(`Cell ${i} textContent: "${cell.textContent}"`);
  console.log(`Cell ${i} innerHTML: "${cell.innerHTML}"`);
});
