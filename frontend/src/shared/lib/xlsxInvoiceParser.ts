import type { SupplierInvoice, InvoiceItem } from '../types';

/**
 * Remove caracteres em chinês (caso existam) e limpa quebras de linha,
 * pois a planilha já vem traduzida em português.
 */
export function cleanTranslatedText(raw?: string): string {
  if (!raw) return '';
  const lines = raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/\s*\([\u4e00-\u9fff]+\)/g, '')
        .replace(/[\u4e00-\u9fff]+/g, '')
        .trim()
    )
    .filter(Boolean);
  return lines.join(' · ');
}

interface ZipEntryData {
  name: string;
  data: Uint8Array;
}

/**
 * Descompacta um arquivo .xlsx (formato ZIP padrão OpenXML) nativamente no navegador
 * usando DecompressionStream('deflate-raw').
 */
async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const files = new Map<string, Uint8Array>();

  // Localizar End of Central Directory (EOCD) assinatura 0x06054b50
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Arquivo .xlsx inválido (cabeçalho ZIP não encontrado).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  const entriesToExtract: {
    name: string;
    compressionMethod: number;
    compressedSize: number;
    localHeaderOffset: number;
  }[] = [];

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const nameBytes = bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen);
    const name = decoder.decode(nameBytes);

    entriesToExtract.push({
      name,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  for (const entry of entriesToExtract) {
    const lh = entry.localHeaderOffset;
    if (view.getUint32(lh, true) !== 0x04034b50) continue;
    const fileNameLen = view.getUint16(lh + 26, true);
    const extraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + fileNameLen + extraLen;
    const compressedSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

    if (entry.compressionMethod === 0) {
      files.set(entry.name, compressedSlice);
    } else if (entry.compressionMethod === 8) {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressedSlice);
      writer.close();
      const decompressedBuffer = await new Response(ds.readable).arrayBuffer();
      files.set(entry.name, new Uint8Array(decompressedBuffer));
    }
  }

  return files;
}

function uint8ToBase64DataUrl(bytes: Uint8Array, fileName: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const ext = fileName.split('.').pop()?.toLowerCase() || 'jpeg';
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

function excelSerialToDatePtBr(serialStr: string): string {
  const num = Number(serialStr);
  if (!Number.isFinite(num) || num < 30000 || num > 70000) {
    // Tenta YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(serialStr.trim())) {
      const [y, m, d] = serialStr.trim().split('-');
      return `${d}/${m}/${y}`;
    }
    return serialStr;
  }
  // Excel base date 1899-12-30
  const utcDays = Math.floor(num - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const y = date.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(xmlText, 'application/xml');
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const result: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName || el.tagName.endsWith(`:${localName}`) || el.tagName === localName) {
      result.push(el);
    }
  }
  return result;
}

function normalizeTargetPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = [...baseDir.split('/').filter(Boolean), ...target.split('/')];
  const resolved: string[] = [];
  for (const p of parts) {
    if (p === '.' || p === '') continue;
    if (p === '..') resolved.pop();
    else resolved.push(p);
  }
  return resolved.join('/');
}

/**
 * Extrai mapa (row 1-indexed -> dataUrl) de imagens embutidas em uma aba do Excel.
 */
function extractSheetImagesByRow(
  sheetPath: string,
  zipFiles: Map<string, Uint8Array>,
  decoder: TextDecoder
): Map<number, string> {
  const rowImages = new Map<number, string>();
  const pathParts = sheetPath.split('/');
  const sheetFile = pathParts.pop()!;
  const sheetDir = pathParts.join('/');
  const sheetRelsPath = `${sheetDir}/_rels/${sheetFile}.rels`;

  const relsBytes = zipFiles.get(sheetRelsPath);
  if (!relsBytes) return rowImages;

  const relsDoc = parseXml(decoder.decode(relsBytes));
  const relEls = getElementsByLocalName(relsDoc, 'Relationship');
  let drawingPath = '';
  for (const rel of relEls) {
    const type = rel.getAttribute('Type') || '';
    const target = rel.getAttribute('Target') || '';
    if (type.includes('/drawing') && target) {
      drawingPath = normalizeTargetPath(sheetDir, target);
      break;
    }
  }
  if (!drawingPath) return rowImages;

  const drawingBytes = zipFiles.get(drawingPath);
  if (!drawingBytes) return rowImages;

  // Mapear rId -> caminho da imagem em drawing.xml.rels
  const drawParts = drawingPath.split('/');
  const drawFile = drawParts.pop()!;
  const drawDir = drawParts.join('/');
  const drawRelsPath = `${drawDir}/_rels/${drawFile}.rels`;
  const rIdToMediaPath = new Map<string, string>();

  const drawRelsBytes = zipFiles.get(drawRelsPath);
  if (drawRelsBytes) {
    const drawRelsDoc = parseXml(decoder.decode(drawRelsBytes));
    for (const rel of getElementsByLocalName(drawRelsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        rIdToMediaPath.set(id, normalizeTargetPath(drawDir, target));
      }
    }
  }

  const drawingDoc = parseXml(decoder.decode(drawingBytes));
  const anchors = [
    ...getElementsByLocalName(drawingDoc, 'twoCellAnchor'),
    ...getElementsByLocalName(drawingDoc, 'oneCellAnchor'),
  ];

  for (const anchor of anchors) {
    const fromEl = getElementsByLocalName(anchor, 'from')[0];
    if (!fromEl) continue;
    const rowEl = getElementsByLocalName(fromEl, 'row')[0];
    if (!rowEl || !rowEl.textContent) continue;
    const zeroBasedRow = parseInt(rowEl.textContent.trim(), 10);
    const oneBasedRow = zeroBasedRow + 1;

    const blipEl = getElementsByLocalName(anchor, 'blip')[0];
    if (!blipEl) continue;
    const embedId =
      blipEl.getAttribute('r:embed') ||
      blipEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ||
      '';
    const mediaPath = rIdToMediaPath.get(embedId);
    if (!mediaPath) continue;

    const mediaBytes = zipFiles.get(mediaPath);
    if (mediaBytes) {
      rowImages.set(oneBasedRow, uint8ToBase64DataUrl(mediaBytes, mediaPath));
    }
  }

  return rowImages;
}

/**
 * Converte uma aba XML do Excel em um mapa de linhas: rowNumber -> { A: 'val', B: 'val', ... }
 */
function parseWorksheetRows(
  sheetXml: string,
  sharedStrings: string[]
): Map<number, Record<string, string>> {
  const doc = parseXml(sheetXml);
  const rowsMap = new Map<number, Record<string, string>>();
  const rowEls = getElementsByLocalName(doc, 'row');

  for (const rowEl of rowEls) {
    const rAttr = rowEl.getAttribute('r');
    const rowNum = rAttr ? parseInt(rAttr, 10) : rowsMap.size + 1;
    const cells: Record<string, string> = {};

    const cellEls = getElementsByLocalName(rowEl, 'c');
    for (const c of cellEls) {
      const ref = c.getAttribute('r') || '';
      const col = ref.replace(/[0-9]/g, '');
      const t = c.getAttribute('t') || '';
      const vEl = getElementsByLocalName(c, 'v')[0];
      const isEl = getElementsByLocalName(c, 'is')[0];

      let val = '';
      if (t === 's' && vEl?.textContent != null) {
        const idx = parseInt(vEl.textContent.trim(), 10);
        val = sharedStrings[idx] ?? '';
      } else if (isEl) {
        const tEls = getElementsByLocalName(isEl, 't');
        val = tEls.map((el) => el.textContent || '').join('');
      } else if (vEl?.textContent != null) {
        val = vEl.textContent.trim();
      }

      if (col && val !== '') {
        cells[col] = val;
      }
    }

    if (Object.keys(cells).length > 0) {
      rowsMap.set(rowNum, cells);
    }
  }

  return rowsMap;
}

function parseNumberSafe(val?: string): number {
  if (!val) return 0;
  const cleaned = val.replace(/[¥R$\s]/g, '').trim();
  if (!cleaned || cleaned === '–' || cleaned === '-') return 0;
  // Se tiver vírgula como decimal e ponto como milhar (ex: 1.200,50)
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const num = parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) ? num : 0;
  }
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    const num = parseFloat(cleaned.replace(',', '.'));
    return Number.isFinite(num) ? num : 0;
  }
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Faz o parse de uma aba no formato visual padrão do Invoice (ex: "Container 19-08", "Container 27-08")
 */
function parseContainerVisualSheet(
  sheetName: string,
  rowsMap: Map<number, Record<string, string>>,
  rowImages: Map<number, string>,
  fileName: string
): SupplierInvoice | null {
  // Encontrar linha de cabeçalho que possui "Código" e "Produto"
  let headerRowNum = -1;
  const colMap: Record<string, string> = {};

  for (const [rNum, cells] of rowsMap.entries()) {
    const valuesLower = Object.entries(cells).map(([col, v]) => [col, v.toLowerCase().trim()]);
    const hasCodigo = valuesLower.some(([, v]) => v.includes('código') || v.includes('codigo') || v === 'sku');
    const hasProduto = valuesLower.some(([, v]) => v.includes('produto') || v.includes('item'));
    if (hasCodigo && hasProduto) {
      headerRowNum = rNum;
      for (const [col, v] of valuesLower) {
        if (v.includes('código') || v.includes('codigo') || v === 'sku') colMap.codigo = col;
        else if (v === 'produto' || v.startsWith('produto')) colMap.produto = col;
        else if (v.includes('descri')) colMap.descricao = col;
        else if (v.includes('embalagem')) colMap.embalagem = col;
        else if (v === 'qtd' || v.includes('quantidade')) colMap.qtd = col;
        else if (v.startsWith('unid')) colMap.unidade = col;
        else if (v.includes('preço') || v.includes('preco')) colMap.preco = col;
        else if (v.startsWith('total')) colMap.total = col;
        else if (v === 'caixas' || v === 'cx') colMap.caixas = col;
        else if (v.includes('por caixa') || v.includes('un/cx')) colMap.unPorCaixa = col;
        else if (v.includes('mista')) colMap.caixaMista = col;
        else if (v.includes('nº') || v.includes('numero') || v.includes('número')) colMap.numCaixas = col;
      }
      break;
    }
  }

  if (headerRowNum === -1 || !colMap.codigo || !colMap.produto) {
    return null;
  }

  // Extrair metadados do topo (linhas 1 a headerRowNum - 1)
  const row2Title = cleanTranslatedText(rowsMap.get(2)?.A || '');
  const row3Subtitle = cleanTranslatedText(rowsMap.get(3)?.A || '')
    .replace(/\s*[·•-]?\s*Valores em\s*¥?\s*(\(yuan\))?/gi, '')
    .trim();

  // Extrair data e tipo do título (ex: "Container 19/08/2026 · Perfumes e acessórios")
  let uploadDate = '';
  let containerType = '';
  const dateMatch = row2Title.match(/(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    uploadDate = excelSerialToDatePtBr(dateMatch[1]);
  } else {
    const sheetDateMatch = sheetName.match(/(\d{2})[-/](\d{2})/);
    if (sheetDateMatch) {
      uploadDate = `${sheetDateMatch[1]}/${sheetDateMatch[2]}/2026`;
    } else {
      uploadDate = new Date().toLocaleDateString('pt-BR');
    }
  }

  if (row2Title.includes('·') || row2Title.includes('•')) {
    const parts = row2Title.split(/[·•]/).map((s) => s.trim());
    if (parts.length > 1) containerType = parts.slice(1).join(' · ');
  }
  if (!containerType) {
    containerType = sheetName;
  }

  const invoiceId = `inv-${uploadDate.replace(/\//g, '-')}-${sheetName.replace(/\s+/g, '-').toLowerCase()}`;
  const items: InvoiceItem[] = [];

  let totalMerchandiseCny = 0;
  let ownBoxes = 0;
  let mixedBoxes = 0;
  let totalBoxes = 0;
  let totalPieces = 0;
  let grossWeightKg = 0;
  let volumeCbm = 0;
  let agentFeeRate = 0.04;
  let agentCommissionCny = 0;
  let freightCny = 0;
  let freightNote = '';
  let grandTotalCny = 0;
  const observations: string[] = [];

  let inItemsSection = true;
  let inObservationsSection = false;
  let lineCounter = 0;

  const sortedRowNums = Array.from(rowsMap.keys()).sort((a, b) => a - b);

  for (const rNum of sortedRowNums) {
    if (rNum <= headerRowNum) continue;
    const cells = rowsMap.get(rNum)!;
    const allRowText = Object.values(cells).join(' ').trim();

    // Verificar se chegou na linha TOTAL da tabela
    const prodColVal = (cells[colMap.produto] || '').trim();
    const codColVal = (cells[colMap.codigo] || '').trim();

    if (prodColVal.toUpperCase() === 'TOTAL' || codColVal.toUpperCase() === 'TOTAL') {
      inItemsSection = false;
      if (colMap.total && cells[colMap.total]) {
        totalMerchandiseCny = parseNumberSafe(cells[colMap.total]);
      }
      if (colMap.caixas && cells[colMap.caixas]) {
        ownBoxes = Math.round(parseNumberSafe(cells[colMap.caixas]));
      }
      continue;
    }

    if (inItemsSection && codColVal && !codColVal.toLowerCase().startsWith('dúzia =')) {
      lineCounter++;
      const sku = codColVal.trim();
      const prodNamePt = cleanTranslatedText(prodColVal) || sku;
      const descPt = cleanTranslatedText(cells[colMap.descricao || 'D']);
      const embPt = cleanTranslatedText(cells[colMap.embalagem || 'E']);
      const qtyOrig = parseNumberSafe(cells[colMap.qtd || 'F']);
      const unitLabel = cleanTranslatedText(cells[colMap.unidade || 'G']) || 'Peça';
      const isDozen =
        unitLabel.toLowerCase().includes('dúzia') || unitLabel.toLowerCase().includes('duzia');
      const qtyPcs = isDozen ? qtyOrig * 12 : qtyOrig;
      const unitPrice = parseNumberSafe(cells[colMap.preco || 'H']);
      const totalPrice =
        parseNumberSafe(cells[colMap.total || 'I']) || Number((qtyPcs * unitPrice).toFixed(2));
      const boxes = Math.round(parseNumberSafe(cells[colMap.caixas || 'J']));
      const unPerBoxRaw = parseNumberSafe(cells[colMap.unPorCaixa || 'K']);
      const unitsPerBox = unPerBoxRaw > 0 ? Math.round(unPerBoxRaw) : undefined;
      const mistaRaw = (cells[colMap.caixaMista || 'L'] || '').toLowerCase();
      const isMixed = mistaRaw.includes('mista') || mistaRaw === '1' || mistaRaw === 'sim';
      const boxNumbers = (cells[colMap.numCaixas || 'M'] || '').trim();

      const embeddedImg = rowImages.get(rNum);
      const fallbackImg = `/products/${sku.replace(/\s+/g, '_')}.jpg`;

      items.push({
        id: `item-${invoiceId}-${lineCounter}`,
        invoice_id: invoiceId,
        line_number: lineCounter,
        supplier_code: sku,
        translated_name_pt: prodNamePt,
        description_pt: descPt || undefined,
        packaging_info: embPt || undefined,
        unit_label: unitLabel,
        qty_original: qtyOrig,
        quantity_pcs: qtyPcs,
        unit_price_cny: unitPrice,
        total_price_cny: Number(totalPrice.toFixed(2)),
        master_boxes: boxes,
        units_per_box: unitsPerBox,
        is_mixed_box: isMixed,
        box_numbers: boxNumbers && boxNumbers !== '–' ? boxNumbers : undefined,
        image_url: embeddedImg || fallbackImg,
        physical_checked_qty: 0,
      });
    } else if (!inItemsSection) {
      // Ler bloco de TOTAIS, VALORES (¥) e OBSERVAÇÕES
      const labelD = cleanTranslatedText(cells.D || cells.B || cells.C || '');
      const valI = cells.I || cells.C || '';
      const noteJ = cleanTranslatedText(cells.J || '');
      const lowerLabel = labelD.toLowerCase();

      if (lowerLabel === 'observações' || lowerLabel === 'observacoes') {
        inObservationsSection = true;
        continue;
      }

      if (inObservationsSection && labelD) {
        if (!labelD.includes('¥') && !labelD.toLowerCase().includes('frete interno')) {
          observations.push(labelD);
        }
        continue;
      }

      if (lowerLabel.includes('total de peças')) {
        totalPieces = Math.round(parseNumberSafe(valI));
      } else if (lowerLabel.includes('caixas próprias') || lowerLabel.includes('caixas proprias')) {
        ownBoxes = Math.round(parseNumberSafe(valI));
      } else if (lowerLabel.includes('caixas mistas')) {
        mixedBoxes = Math.round(parseNumberSafe(valI));
      } else if (lowerLabel.includes('total de caixas')) {
        totalBoxes = Math.round(parseNumberSafe(valI));
      } else if (lowerLabel.includes('peso bruto')) {
        grossWeightKg = parseNumberSafe(valI);
      } else if (lowerLabel.includes('cubagem')) {
        volumeCbm = Number(parseNumberSafe(valI).toFixed(4));
      } else if (lowerLabel.includes('total da mercadoria')) {
        totalMerchandiseCny = Number(parseNumberSafe(valI).toFixed(2));
      } else if (lowerLabel.includes('taxa do agente')) {
        agentFeeRate = parseNumberSafe(valI);
      } else if (lowerLabel.includes('comissão do agente') || lowerLabel.includes('comissao do agente')) {
        agentCommissionCny = Number(parseNumberSafe(valI).toFixed(2));
      } else if (lowerLabel.includes('frete interno')) {
        freightCny = Number(parseNumberSafe(valI).toFixed(2));
        if (noteJ) freightNote = noteJ;
      } else if (lowerLabel.includes('total geral')) {
        grandTotalCny = Number(parseNumberSafe(valI).toFixed(2));
      } else if (allRowText && !lowerLabel.includes('totais') && !lowerLabel.includes('valores')) {
        // Ignore
      }
    }
  }

  if (items.length === 0) return null;

  // Fallbacks calculados caso a planilha não tenha rodapé explícito
  if (!totalPieces) {
    totalPieces = items.reduce((acc, it) => acc + it.quantity_pcs, 0);
  }
  if (!ownBoxes) {
    ownBoxes = items.reduce((acc, it) => acc + (it.master_boxes || 0), 0);
  }
  if (!totalBoxes) {
    totalBoxes = ownBoxes + mixedBoxes;
  }
  if (!totalMerchandiseCny) {
    totalMerchandiseCny = Number(
      items.reduce((acc, it) => acc + (it.total_price_cny || 0), 0).toFixed(2)
    );
  }
  if (!agentCommissionCny && totalMerchandiseCny > 0) {
    agentCommissionCny = Number((totalMerchandiseCny * agentFeeRate).toFixed(2));
  }
  if (!grandTotalCny && totalMerchandiseCny > 0) {
    grandTotalCny = Number((totalMerchandiseCny + agentCommissionCny + freightCny).toFixed(2));
  }

  return {
    id: invoiceId,
    invoice_number: row2Title || `Container ${uploadDate} · ${containerType}`,
    file_name: `${fileName} (${sheetName})`,
    upload_date: uploadDate,
    container_type: containerType,
    origin_agent: row3Subtitle || 'Daqing • Consolidado Zeyun',
    gross_weight_kg: grossWeightKg || undefined,
    volume_cbm: volumeCbm || undefined,
    own_boxes: ownBoxes,
    mixed_boxes: mixedBoxes,
    total_merchandise_cny: totalMerchandiseCny,
    agent_fee_rate: agentFeeRate,
    agent_commission_cny: agentCommissionCny,
    freight_cny: freightCny,
    freight_note: freightNote || undefined,
    grand_total_cny: grandTotalCny,
    observations: observations.length > 0 ? observations : undefined,
    status: 'PROCESSED',
    total_items: items.length,
    total_boxes: totalBoxes,
    total_pieces: totalPieces,
    items,
  };
}

/**
 * Faz o parse da aba "Dados" + "Totais" caso a planilha tenha apenas a tabela estruturada.
 */
function parseStructuredDadosSheet(
  dadosRows: Map<number, Record<string, string>>,
  totaisRows: Map<number, Record<string, string>> | undefined,
  fileName: string
): SupplierInvoice[] {
  const header = dadosRows.get(1);
  if (!header) return [];

  const grouped = new Map<string, InvoiceItem[]>();
  const metaByDate = new Map<string, { tipo: string; cliente: string }>();

  for (const [rNum, cells] of dadosRows.entries()) {
    if (rNum === 1) continue;
    const invDateRaw = cells.A || '';
    const sku = (cells.E || '').trim();
    if (!sku) continue;

    const datePt = excelSerialToDatePtBr(invDateRaw);
    const tipo = cleanTranslatedText(cells.B || 'Geral');
    const cliente = cleanTranslatedText(cells.C || 'Daqing');
    metaByDate.set(invDateRaw, { tipo, cliente });

    const invId = `inv-${datePt.replace(/\//g, '-')}`;
    const lineNo = parseInt(cells.D || '1', 10);
    const prodPt = cleanTranslatedText(cells.F || sku);
    const descPt = cleanTranslatedText(cells.H || '');
    const embPt = cleanTranslatedText(cells.I || '');
    const qtyOrig = parseNumberSafe(cells.J);
    const unitLabel = cleanTranslatedText(cells.K || 'Peça');
    const qtyPcs = parseNumberSafe(cells.L) || qtyOrig;
    const unitPrice = parseNumberSafe(cells.M);
    const totalPrice = parseNumberSafe(cells.N) || Number((qtyPcs * unitPrice).toFixed(2));
    const boxes = Math.round(parseNumberSafe(cells.O));
    const unPerBox = parseNumberSafe(cells.P);
    const isMixed = cells.Q === '1' || (cells.Q || '').toLowerCase().includes('mista');
    const boxNums = (cells.R || '').trim();

    const item: InvoiceItem = {
      id: `item-${invId}-${lineNo}`,
      invoice_id: invId,
      line_number: lineNo,
      supplier_code: sku,
      translated_name_pt: prodPt,
      description_pt: descPt || undefined,
      packaging_info: embPt || undefined,
      unit_label: unitLabel,
      qty_original: qtyOrig,
      quantity_pcs: qtyPcs,
      unit_price_cny: unitPrice,
      total_price_cny: Number(totalPrice.toFixed(2)),
      master_boxes: boxes,
      units_per_box: unPerBox > 0 ? Math.round(unPerBox) : undefined,
      is_mixed_box: isMixed,
      box_numbers: boxNums || undefined,
      image_url: `/products/${sku.replace(/\s+/g, '_')}.jpg`,
      physical_checked_qty: 0,
    };

    const list = grouped.get(invDateRaw) || [];
    list.push(item);
    grouped.set(invDateRaw, list);
  }

  // Ler totais por invoice_data
  const totalsByDate = new Map<string, Record<string, number>>();
  if (totaisRows) {
    for (const [rNum, cells] of totaisRows.entries()) {
      if (rNum === 1) continue;
      const dKey = cells.A || '';
      const field = cells.B || '';
      const val = parseNumberSafe(cells.C);
      if (dKey && field) {
        const rec = totalsByDate.get(dKey) || {};
        rec[field] = val;
        totalsByDate.set(dKey, rec);
      }
    }
  }

  const invoices: SupplierInvoice[] = [];
  for (const [rawDate, items] of grouped.entries()) {
    const datePt = excelSerialToDatePtBr(rawDate);
    const meta = metaByDate.get(rawDate) || { tipo: 'Geral', cliente: 'Daqing' };
    const tots = totalsByDate.get(rawDate) || {};
    const invId = `inv-${datePt.replace(/\//g, '-')}`;

    const ownBoxes = tots.caixas_proprias ?? items.reduce((a, b) => a + (b.master_boxes || 0), 0);
    const mixedBoxes = tots.caixas_mistas ?? 0;
    const totalBoxes = tots.total_caixas ?? ownBoxes + mixedBoxes;
    const totalPieces = tots.total_pecas ?? items.reduce((a, b) => a + b.quantity_pcs, 0);

    invoices.push({
      id: invId,
      invoice_number: `Container ${datePt} · ${meta.tipo}`,
      file_name: `${fileName}`,
      upload_date: datePt,
      container_type: meta.tipo,
      origin_agent: `${meta.cliente} • Carga consolidada`,
      gross_weight_kg: tots.peso_bruto || undefined,
      volume_cbm: tots.cubagem || undefined,
      own_boxes: ownBoxes,
      mixed_boxes: mixedBoxes,
      total_merchandise_cny: tots.total_mercadoria,
      agent_fee_rate: tots.taxa_agente || 0.04,
      agent_commission_cny: tots.comissao_agente,
      freight_cny: tots.frete_interno_maritimo || 0,
      grand_total_cny: tots.total_geral,
      status: 'PROCESSED',
      total_items: items.length,
      total_boxes: totalBoxes,
      total_pieces: totalPieces,
      items,
    });
  }

  return invoices;
}

/**
 * Faz o parse de um arquivo .xlsx ou .csv selecionado pelo usuário no navegador.
 */
export async function parseInvoiceSpreadsheet(file: File): Promise<SupplierInvoice[]> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const sep = lines[0]?.includes(';') ? ';' : ',';
    const rowsMap = new Map<number, Record<string, string>>();
    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S'];
    lines.forEach((line, idx) => {
      const parts = line.split(sep).map((s) => s.replace(/^"|"$/g, '').trim());
      const rec: Record<string, string> = {};
      parts.forEach((val, cIdx) => {
        if (cols[cIdx] && val) rec[cols[cIdx]] = val;
      });
      rowsMap.set(idx + 1, rec);
    });
    const visual = parseContainerVisualSheet(file.name.replace(/\.csv$/i, ''), rowsMap, new Map(), file.name);
    if (visual) return [visual];
    return parseStructuredDadosSheet(rowsMap, undefined, file.name);
  }

  const buffer = await file.arrayBuffer();
  const zipFiles = await unzipXlsx(buffer);
  const decoder = new TextDecoder('utf-8');

  // 1. Ler sharedStrings.xml
  const sharedStrings: string[] = [];
  const ssBytes = zipFiles.get('xl/sharedStrings.xml');
  if (ssBytes) {
    const ssDoc = parseXml(decoder.decode(ssBytes));
    const siEls = getElementsByLocalName(ssDoc, 'si');
    for (const si of siEls) {
      const tEls = getElementsByLocalName(si, 't');
      sharedStrings.push(tEls.map((t) => t.textContent || '').join(''));
    }
  }

  // 2. Ler workbook.xml e workbook.xml.rels para mapear nome da aba -> arquivo sheetX.xml
  const rIdToTarget = new Map<string, string>();
  const wbRelsBytes = zipFiles.get('xl/_rels/workbook.xml.rels');
  if (wbRelsBytes) {
    const wbRelsDoc = parseXml(decoder.decode(wbRelsBytes));
    for (const rel of getElementsByLocalName(wbRelsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        rIdToTarget.set(id, normalizeTargetPath('xl', target));
      }
    }
  }

  const sheetDefs: { name: string; path: string }[] = [];
  const wbBytes = zipFiles.get('xl/workbook.xml');
  if (wbBytes) {
    const wbDoc = parseXml(decoder.decode(wbBytes));
    const sheetEls = getElementsByLocalName(wbDoc, 'sheet');
    sheetEls.forEach((sEl, idx) => {
      const name = sEl.getAttribute('name') || `Sheet${idx + 1}`;
      const rId =
        sEl.getAttribute('r:id') ||
        sEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
        '';
      const targetPath = rIdToTarget.get(rId) || `xl/worksheets/sheet${idx + 1}.xml`;
      sheetDefs.push({ name, path: targetPath });
    });
  }

  const visualInvoices: SupplierInvoice[] = [];
  let dadosRows: Map<number, Record<string, string>> | undefined;
  let totaisRows: Map<number, Record<string, string>> | undefined;

  for (const sheetDef of sheetDefs) {
    const sheetBytes = zipFiles.get(sheetDef.path);
    if (!sheetBytes) continue;
    const rowsMap = parseWorksheetRows(decoder.decode(sheetBytes), sharedStrings);
    const lowerName = sheetDef.name.toLowerCase().trim();

    if (lowerName === 'dados') {
      dadosRows = rowsMap;
    } else if (lowerName === 'totais') {
      totaisRows = rowsMap;
    } else if (lowerName === 'dicionario' || lowerName === 'dicionário') {
      continue;
    } else {
      const rowImages = extractSheetImagesByRow(sheetDef.path, zipFiles, decoder);
      const parsed = parseContainerVisualSheet(sheetDef.name, rowsMap, rowImages, file.name);
      if (parsed) {
        visualInvoices.push(parsed);
      }
    }
  }

  if (visualInvoices.length > 0) {
    return visualInvoices;
  }

  if (dadosRows) {
    return parseStructuredDadosSheet(dadosRows, totaisRows, file.name);
  }

  throw new Error(
    'Não foi possível encontrar colunas no padrão do Invoice (Código, Produto, Descrição, Embalagem, Qtd) na planilha enviada.'
  );
}

