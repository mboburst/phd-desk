// Writes a .docx whose citations are real Zotero fields: in Word, Zotero > Refresh recognises them.
import { get, settings } from './store.js';
import { apaParts, citeText, sortKey, suffixes, toCsl } from './refs.js';
import { sanitize } from './util.js';
import { omml } from './tex.js';

const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const run = (t, f = {}) => t ? `<w:r>${f.b || f.i || f.link ? `<w:rPr>${f.b ? '<w:b/>' : ''}${f.i ? '<w:i/>' : ''}${f.link ? '<w:color w:val="0B7285"/><w:u w:val="single"/>' : ''}</w:rPr>` : ''}${t.split('\n').map(l => `<w:t xml:space="preserve">${x(l)}</w:t>`).join('<w:br/>')}</w:r>` : '';
const fld = t => `<w:r><w:fldChar w:fldCharType="${t}"/></w:r>`;

export function buildDocx(title, html) {
  const root = sanitize(html), cited = new Map(), rels = [], media = [], uid = settings().zuid;
  for (const c of root.querySelectorAll('span.cite')) for (const id of (c.dataset.refs || '').split(' ')) { const r = get('refs', id); if (r) cited.set(id, r); }
  const sfx = suffixes([...cited.values()]);
  const cite = c => {
    const refs = (c.dataset.refs || '').split(' ').map(id => get('refs', id)).filter(Boolean); if (!refs.length) return run(c.textContent);
    const yearOnly = c.dataset.mode === 'y', narrative = (yearOnly || c.dataset.mode === 'n') && refs.length === 1, text = citeText(refs, narrative ? 'n' : 'p', c.dataset.loc, sfx);
    if (!uid || refs.some(r => !r.zk)) return run(yearOnly ? c.textContent : text); // not a Zotero item: plain text
    let lead = '', shown = text; if (narrative) { const k = text.indexOf(' ('); lead = yearOnly ? '' : text.slice(0, k + 1); shown = text.slice(k + 1); }
    const code = { citationID: Math.random().toString(36).slice(2, 10), properties: { formattedCitation: shown, plainCitation: shown, noteIndex: 0 }, citationItems: refs.map(r => ({ id: r.zk, uris: [`http://zotero.org/users/${uid}/items/${r.zk}`], itemData: toCsl(r), ...(c.dataset.loc && r === refs.at(-1) && { locator: c.dataset.loc.replace(/^pp?\.\s*/, ''), label: 'page' }), ...(narrative && { 'suppress-author': true }) })), schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' };
    return run(lead) + fld('begin') + `<w:r><w:instrText xml:space="preserve"> ADDIN ZOTERO_ITEM CSL_CITATION ${x(JSON.stringify(code))} </w:instrText></w:r>` + fld('separate') + run(shown) + fld('end');
  };
  const inl = (n, f = {}) => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return run(c.data, f); const t = c.tagName;
    if (c.classList.contains('cite')) return cite(c); if (c.classList.contains('math')) return math(c); if (t === 'BR') return '<w:r><w:br/></w:r>';
    if (t === 'IMG') return image(c);
    if (t === 'A') { rels.push(`<Relationship Id="rL${rels.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${x(c.href)}" TargetMode="External"/>`); return `<w:hyperlink r:id="rL${rels.length}">${run(c.textContent, { ...f, link: 1 })}</w:hyperlink>`; }
    return inl(c, { ...f, b: f.b || t === 'B' || t === 'STRONG', i: f.i || t === 'I' || t === 'EM' });
  }).join('');
  let eq = 0; // a formula on its own line becomes its own paragraph: see content()
  const math = c => {
    const big = !!c.dataset.display, m = omml(c.dataset.tex, big); if (!m) return run(c.textContent); if (!big) return `<m:oMath>${m}</m:oMath>`;
    const inner = c.dataset.num ? `<m:eqArr><m:eqArrPr><m:maxDist m:val="1"/></m:eqArrPr><m:e>${m}<m:r><m:rPr><m:sty m:val="p"/></m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t>#(${++eq})</m:t></m:r></m:e></m:eqArr>` : m;
    return `\u0000<m:oMathPara><m:oMath>${inner}</m:oMath></m:oMathPara>\u0000`;
  };
  const content = (inner, style, extra) => inner.includes('\u0000') ? inner.split('\u0000').map((s, i) => i ? s.replace(/^(<w:r>(?:<w:rPr>.*?<\/w:rPr>)?<w:t xml:space="preserve">)\s+/, '$1') : s).map((s, i) => i % 2 || /<w:t[ >]|<w:drawing|<m:oMath>/.test(s) ? p(s, style, i > 1 ? '' : extra) : '').join('') : p(inner, style, extra);
  function image(im) {
    const m = im.src.match(/^data:image\/(png|jpeg|gif);base64,(.*)$/); if (!m) return ''; const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)), name = `image${media.length + 1}.${m[1]}`; media.push([`word/media/${name}`, bytes]);
    rels.push(`<Relationship Id="rL${rels.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
    let w = 600, h = 400; const v = new DataView(bytes.buffer); if (m[1] === 'png') { w = v.getUint32(16); h = v.getUint32(20); } const k = Math.min(1, 600 / w), cx = Math.round(w * k * 9525), cy = Math.round(h * k * 9525), id = media.length;
    return `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rL${rels.length}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  const p = (inner, style, extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>${inner}</w:p>`;
  let orderedLists = 0;
  const block = n => {
    if (n.nodeType === 3) return n.data.trim() ? p(run(n.data)) : ''; const t = n.tagName;
    if (/^H[1-4]$/.test(t)) return content(inl(n), 'Heading' + t[1]);
    if (t === 'UL' || t === 'OL') { const num = t === 'UL' ? 1 : ++orderedLists + 1; return [...n.children].map(li => content(inl(li), 'ListParagraph', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${num}"/></w:numPr>`)).join(''); }
    if (t === 'BLOCKQUOTE') return content(inl(n), 'Quote');
    if (t === 'TABLE') { const rows = [...n.querySelectorAll('tr')], cols = Math.max(1, ...rows.map(r => r.children.length)); return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="BFC8CC"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${Math.floor(9000 / cols)}"/>`.repeat(cols)}</w:tblGrid>${rows.map(r => `<w:tr>${[...r.children].map(c => `<w:tc><w:tcPr>${c.colSpan > 1 ? `<w:gridSpan w:val="${c.colSpan}"/>` : ''}</w:tcPr>${content(inl(c))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${p('')}`; }
    return content(inl(n));
  };
  let body = p(run(title), 'Title') + [...root.childNodes].map(block).join('');
  if (cited.size) body += p(run('References'), 'Heading1') + [...cited.values()].sort((a, b) => sortKey(a).localeCompare(sortKey(b))).map(r => p(apaParts(r, sfx[r.id]).map(q => run(q.t, q)).join(''), 'Bibliography')).join('');
  const NS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', PK = 'http://schemas.openxmlformats.org/package/2006/', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/', MT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const st = (id, name, ppr, rpr, base = 'Normal') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : `<w:basedOn w:val="${base}"/>`}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const styles = `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault></w:docDefaults>${st('Normal', 'Normal', '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>', '').replace('w:styleId', 'w:default="1" w:styleId')}${st('Title', 'Title', '<w:spacing w:after="240"/>', '<w:b/><w:sz w:val="34"/>')}${[1, 2, 3, 4].map(i => st('Heading' + i, 'heading ' + i, `<w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${i - 1}"/>`, `<w:b/>${i > 2 ? '<w:i/>' : ''}<w:sz w:val="${[30, 27, 25, 24][i - 1]}"/>`)).join('')}${st('ListParagraph', 'List Paragraph', '<w:ind w:left="720"/>', '')}${st('Quote', 'Quote', '<w:ind w:left="720" w:right="720"/>', '')}${st('Bibliography', 'Bibliography', '<w:ind w:left="720" w:hanging="720"/>', '')}</w:styles>`;
  const abs = (id, f, t) => `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`;
  const nums = `<w:numbering ${NS}>${abs(0, 'bullet', '•')}${abs(1, 'decimal', '%1.')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: orderedLists }, (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  return zip([
    ['[Content_Types].xml', `${H}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="${MT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${MT}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${MT}numbering+xml"/></Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${OD}officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${H}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${OD}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OD}numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`],
    ['word/document.xml', `${H}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ['word/styles.xml', H + styles], ['word/numbering.xml', H + nums], ...media]);
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(files, type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, h = new DataView(new ArrayBuffer(30)), c = crc(d);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x21, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    const e = new DataView(new ArrayBuffer(46)); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 0x21, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, off, true);
    parts.push(h, n, d); dir.push(e, n); off += 30 + n.length + d.length;
  }
  const size = dir.reduce((a, b) => a + b.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...dir, end], { type });
}
