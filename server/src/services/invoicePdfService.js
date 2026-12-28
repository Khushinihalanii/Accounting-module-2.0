import PDFDocument from 'pdfkit';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import { getReceivableInvoiceById } from './receivableInvoiceService.js';
import { BILL_ALLOCATION, normalizeBillAllocationMethod } from '../config/billAllocation.js';

function formatMoney(amount, symbol = 'Rs.') {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}${symbol} ${formatted}`;
}

function formatDate(d) {
  if (!d) return '-';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function amountToIndianWords(amount) {
  const val = Math.round((Number(amount) || 0) * 100) / 100;
  if (!val) return 'INR Zero Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n) {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  }

  function threeDigits(n) {
    if (n === 0) return '';
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
  }

  const whole = Math.floor(Math.abs(val));
  const paise = Math.round((Math.abs(val) - whole) * 100);

  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const remainder = whole % 1000;

  const parts = [];
  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigits(remainder));

  const rupeeText = parts.length ? `${parts.join(' ')} Rupees` : 'Zero Rupees';
  if (paise > 0) {
    return `INR ${rupeeText} and ${twoDigits(paise)} Paise Only`;
  }
  return `INR ${rupeeText} Only`;
}

function buildPartyAddress(invoice) {
  if (invoice.billingAddress && invoice.billingAddress.trim()) {
    return invoice.billingAddress.trim();
  }
  const cm = invoice.customerMaster;
  if (cm) {
    const parts = [
      cm.address,
      cm.addressLine2,
      [cm.city, cm.state, cm.pinCode].filter(Boolean).join(', '),
      cm.country && cm.country !== 'India' ? cm.country : '',
    ].filter((x) => x && String(x).trim());
    if (parts.length) return parts.join(', ');
  }
  const md = invoice.customerLedger?.mailingDetails;
  if (md) {
    const parts = [
      md.address,
      md.addressLine2,
      [md.city, md.state, md.pincode].filter(Boolean).join(', '),
      md.country && md.country !== 'India' ? md.country : '',
    ].filter((x) => x && String(x).trim());
    if (parts.length) return parts.join(', ');
  }
  return [invoice.customerState, invoice.customerStateCode ? `State Code ${invoice.customerStateCode}` : '']
    .filter(Boolean)
    .join(' — ');
}

function buildSellerAddress(company, branch) {
  if (branch && (branch.address || branch.city || branch.state)) {
    return [
      branch.address,
      [branch.city, branch.state, branch.pinCode].filter(Boolean).join(', '),
    ]
      .filter((x) => x && String(x).trim())
      .join(', ');
  }
  return [
    company?.address,
    [company?.city, company?.state, company?.pinCode].filter(Boolean).join(', '),
    company?.country && company.country !== 'India' ? company.country : '',
  ]
    .filter((x) => x && String(x).trim())
    .join(', ');
}

/**
 * Render a clean, multi-page A4 TAX INVOICE PDF Buffer from the saved ReceivableInvoice DB document.
 */
export async function generateReceivableInvoicePdf(companyId, invoiceId) {
  const [invoice, company, bankLedgers] = await Promise.all([
    getReceivableInvoiceById(companyId, invoiceId),
    Company.findById(companyId).lean(),
    Ledger.find({
      company: companyId,
      accountType: 'Bank',
      isActive: true,
      'bankingDetails.accountNumber': { $gt: '' },
    })
      .select('name bankingDetails')
      .limit(1)
      .lean(),
  ]);

  const primaryBank = bankLedgers?.[0]?.bankingDetails || null;
  const currencyCode = company?.currencyCode || 'INR';
  const moneyLabel = currencyCode === 'INR' ? 'Rs.' : currencyCode;

  return await new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
        bufferPages: true,
        info: {
          Title: `Tax Invoice ${invoice.invoiceNumber}`,
          Author: company?.mailingName || company?.name || 'FIDS Accounting ERP',
          Subject: `Receivable Invoice ${invoice.invoiceNumber}`,
        },
      });

      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const PAGE_W = doc.page.width;
      const PAGE_H = doc.page.height;
      const MARGIN = 36;
      const CONTENT_W = PAGE_W - MARGIN * 2;
      const BOTTOM_LIMIT = PAGE_H - 54;

      const NAVY = '#0f172a';
      const SLATE = '#475569';
      const MUTED = '#64748b';
      const BORDER = '#cbd5e1';
      const LIGHT_BG = '#f8fafc';
      const ACCENT = '#1d4ed8';

      const isDraft = invoice.status === 'draft';
      const isCancelled = invoice.status === 'cancelled';
      const isInterstate = invoice.supplyType === 'Interstate';

      const sellerName = company?.mailingName || company?.name || 'Company';
      const branchObj = invoice.branch && typeof invoice.branch === 'object' ? invoice.branch : null;
      const sellerAddr = buildSellerAddress(company, branchObj);
      const sellerGstin = branchObj?.gstin || company?.gstin || '';
      const sellerPan = branchObj?.pan || company?.pan || '';
      const sellerContact = [
        branchObj?.phone || company?.phone || company?.mobile ? `Ph: ${branchObj?.phone || company?.phone || company?.mobile}` : '',
        branchObj?.email || company?.email ? `Email: ${branchObj?.email || company?.email}` : '',
      ]
        .filter(Boolean)
        .join('  |  ');

      const buyerName = invoice.customerName || invoice.customerLedger?.name || 'Customer';
      const buyerAddr = buildPartyAddress(invoice);
      const shippingAddr =
        invoice.shippingAddress && invoice.shippingAddress.trim() && invoice.shippingAddress.trim() !== buyerAddr
          ? invoice.shippingAddress.trim()
          : '';
      const buyerGstin = invoice.customerGstin || invoice.customerMaster?.gstin || invoice.customerLedger?.taxDetails?.gstin || 'Unregistered';
      const posText = [invoice.placeOfSupplyState, invoice.placeOfSupplyCode ? `(${invoice.placeOfSupplyCode})` : '']
        .filter(Boolean)
        .join(' ');

      // Draw Top Company + TAX INVOICE Banner
      let y = MARGIN;
      doc.rect(MARGIN, y, CONTENT_W, 4).fill(NAVY);
      y += 12;

      const leftHeaderW = CONTENT_W * 0.62;
      const rightHeaderW = CONTENT_W * 0.36;
      const rightX = MARGIN + CONTENT_W - rightHeaderW;

      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(15).text(sellerName, MARGIN, y, { width: leftHeaderW });
      let leftY = doc.y + 2;
      if (branchObj?.name) {
        doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8.5).text(`Branch: ${branchObj.name}${branchObj.code ? ` (${branchObj.code})` : ''}`, MARGIN, leftY, { width: leftHeaderW });
        leftY = doc.y + 2;
      }
      if (sellerAddr) {
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(sellerAddr, MARGIN, leftY, { width: leftHeaderW });
        leftY = doc.y + 2;
      }
      const taxIds = [sellerGstin ? `GSTIN: ${sellerGstin}` : '', sellerPan ? `PAN: ${sellerPan}` : '']
        .filter(Boolean)
        .join('   |   ');
      if (taxIds) {
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.5).text(taxIds, MARGIN, leftY, { width: leftHeaderW });
        leftY = doc.y + 2;
      }
      if (sellerContact) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(sellerContact, MARGIN, leftY, { width: leftHeaderW });
        leftY = doc.y + 2;
      }

      // Right Side: TAX INVOICE Heading + Status
      const titleText = isDraft ? 'DRAFT INVOICE' : isCancelled ? 'CANCELLED INVOICE' : 'TAX INVOICE';
      doc.fillColor(isCancelled ? '#b91c1c' : isDraft ? '#b45309' : ACCENT)
        .font('Helvetica-Bold')
        .fontSize(16)
        .text(titleText, rightX, y, { width: rightHeaderW, align: 'right' });

      const metaBoxY = y + 22;
      const metaRows = [
        ['Invoice No.', invoice.invoiceNumber || '-'],
        ['Invoice Date', formatDate(invoice.invoiceDate)],
        ['Due Date', formatDate(invoice.dueDate)],
        ['Ref / PO No.', invoice.referenceNumber || '-'],
        ['Bill Allocation', normalizeBillAllocationMethod(invoice.billingType) || BILL_ALLOCATION.AGAINST_BILL],
        ['Status', String(invoice.paymentStatus || invoice.status || 'Posted').toUpperCase()],
      ];
      let metaY = metaBoxY;
      for (const [k, v] of metaRows) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(`${k}:`, rightX, metaY, { width: rightHeaderW * 0.45 });
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8).text(String(v), rightX + rightHeaderW * 0.45, metaY, {
          width: rightHeaderW * 0.55,
          align: 'right',
        });
        metaY += 12;
      }

      y = Math.max(leftY, metaY) + 10;
      doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_W, y).strokeColor(BORDER).lineWidth(0.8).stroke();
      y += 10;

      // Bill To & Supply Metadata Box
      const boxStartY = y;
      const halfW = (CONTENT_W - 12) / 2;

      doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8).text('BILL TO (CUSTOMER / DEBTOR)', MARGIN + 8, y + 6, { width: halfW - 16 });
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text(buyerName, MARGIN + 8, doc.y + 2, { width: halfW - 16 });
      if (buyerAddr) {
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.2).text(buyerAddr, MARGIN + 8, doc.y + 2, { width: halfW - 16 });
      }
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8).text(`GSTIN: ${buyerGstin}`, MARGIN + 8, doc.y + 3, { width: halfW - 16 });
      const leftBoxEndY = doc.y + 8;

      const rightColX = MARGIN + halfW + 12;
      doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8).text(
        shippingAddr ? 'SHIP TO / SUPPLY DETAILS' : 'SUPPLY & TAX DETAILS',
        rightColX + 8,
        y + 6,
        { width: halfW - 16 }
      );
      if (shippingAddr) {
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.2).text(shippingAddr, rightColX + 8, doc.y + 2, { width: halfW - 16 });
      }
      doc.fillColor(SLATE).font('Helvetica').fontSize(8.2).text(
        `Place of Supply: ${posText || 'As per billing address'}`,
        rightColX + 8,
        doc.y + 3,
        { width: halfW - 16 }
      );
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.2).text(
        `Supply Type: ${invoice.supplyType || 'Intrastate'} (${isInterstate ? 'IGST' : 'CGST + SGST'})`,
        rightColX + 8,
        doc.y + 2,
        { width: halfW - 16 }
      );
      if (invoice.voucherNumber) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8).text(
          `Voucher Ref: ${invoice.voucherNumber}`,
          rightColX + 8,
          doc.y + 2,
          { width: halfW - 16 }
        );
      }
      const rightBoxEndY = doc.y + 8;

      const boxH = Math.max(leftBoxEndY, rightBoxEndY) - boxStartY;
      doc.roundedRect(MARGIN, boxStartY, halfW, boxH, 4).strokeColor(BORDER).lineWidth(0.75).stroke();
      doc.roundedRect(rightColX, boxStartY, halfW, boxH, 4).strokeColor(BORDER).lineWidth(0.75).stroke();

      y = boxStartY + boxH + 12;

      // Items Table Configuration (total width = CONTENT_W = ~523pt)
      const cols = isInterstate
        ? [
            { key: 'idx', label: '#', w: 22, align: 'center' },
            { key: 'desc', label: 'Item / Service Description', w: 155, align: 'left' },
            { key: 'hsn', label: 'HSN/SAC', w: 48, align: 'center' },
            { key: 'qty', label: 'Qty', w: 38, align: 'right' },
            { key: 'rate', label: 'Rate', w: 58, align: 'right' },
            { key: 'disc', label: 'Disc.', w: 40, align: 'right' },
            { key: 'taxable', label: 'Taxable', w: 62, align: 'right' },
            { key: 'igst', label: 'IGST', w: 44, align: 'right' },
            { key: 'total', label: 'Total', w: 56, align: 'right' },
          ]
        : [
            { key: 'idx', label: '#', w: 20, align: 'center' },
            { key: 'desc', label: 'Item / Service Description', w: 132, align: 'left' },
            { key: 'hsn', label: 'HSN/SAC', w: 44, align: 'center' },
            { key: 'qty', label: 'Qty', w: 34, align: 'right' },
            { key: 'rate', label: 'Rate', w: 52, align: 'right' },
            { key: 'disc', label: 'Disc.', w: 34, align: 'right' },
            { key: 'taxable', label: 'Taxable', w: 56, align: 'right' },
            { key: 'cgst', label: 'CGST', w: 48, align: 'right' },
            { key: 'sgst', label: 'SGST', w: 48, align: 'right' },
            { key: 'total', label: 'Total', w: 55, align: 'right' },
          ];

      function drawTableHeader(atY) {
        doc.rect(MARGIN, atY, CONTENT_W, 20).fill(NAVY);
        let cx = MARGIN;
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
        for (const col of cols) {
          doc.text(col.label, cx + 3, atY + 6, { width: col.w - 6, align: col.align });
          cx += col.w;
        }
        return atY + 20;
      }

      y = drawTableHeader(y);

      const items = Array.isArray(invoice.items) ? invoice.items : [];
      items.forEach((item, index) => {
        const titleLine = item.itemName && item.description && item.itemName !== item.description
          ? `${item.itemName}\n${item.description}`
          : (item.itemName || item.description || '-');
        const descCol = cols.find((c) => c.key === 'desc');
        doc.font('Helvetica').fontSize(7.8);
        const descHeight = doc.heightOfString(titleLine, { width: descCol.w - 6 });
        const rowH = Math.max(22, descHeight + 10);

        if (y + rowH > BOTTOM_LIMIT - 20) {
          doc.addPage();
          y = MARGIN;
          doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text(
            `TAX INVOICE ${invoice.invoiceNumber} (Continued)`,
            MARGIN,
            y,
            { width: CONTENT_W, align: 'right' }
          );
          y += 14;
          y = drawTableHeader(y);
        }

        if (index % 2 === 1) {
          doc.rect(MARGIN, y, CONTENT_W, rowH).fill(LIGHT_BG);
        }
        doc.moveTo(MARGIN, y + rowH).lineTo(MARGIN + CONTENT_W, y + rowH).strokeColor('#e2e8f0').lineWidth(0.5).stroke();

        const cgstText = `${Number(item.cgstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n(${Number(item.cgstRate || 0)}%)`;
        const sgstText = `${Number(item.sgstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n(${Number(item.sgstRate || 0)}%)`;
        const igstText = `${Number(item.igstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n(${Number(item.igstRate || 0)}%)`;

        const rowMap = {
          idx: String(index + 1),
          desc: titleLine,
          hsn: item.hsnSacCode || '-',
          qty: `${Number(item.quantity || 0)} ${item.unit || ''}`.trim(),
          rate: Number(item.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
          disc: Number(item.discountAmount || 0) > 0 ? Number(item.discountAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
          taxable: Number(item.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
          cgst: cgstText,
          sgst: sgstText,
          igst: igstText,
          total: Number(item.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        };

        let cx = MARGIN;
        for (const col of cols) {
          const isBold = col.key === 'total' || col.key === 'taxable';
          doc.fillColor(NAVY).font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(col.key === 'cgst' || col.key === 'sgst' || col.key === 'igst' ? 6.8 : 7.8);
          doc.text(rowMap[col.key] ?? '', cx + 3, y + 5, { width: col.w - 6, align: col.align });
          cx += col.w;
        }
        y += rowH;
      });

      y += 12;
      if (y + 165 > BOTTOM_LIMIT) {
        doc.addPage();
        y = MARGIN;
      }

      // Left: Amount in Words + Terms/Bank; Right: Exact Totals Summary
      const summaryLeftW = CONTENT_W * 0.54;
      const summaryRightW = CONTENT_W * 0.42;
      const summaryRightX = MARGIN + CONTENT_W - summaryRightW;

      const summaryStartY = y;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.8).text('AMOUNT CHARGEABLE (IN WORDS)', MARGIN, y, { width: summaryLeftW });
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.8).text(amountToIndianWords(invoice.totalAmount), MARGIN, doc.y + 3, { width: summaryLeftW });

      let leftSummaryY = doc.y + 10;
      if (invoice.narration) {
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.8).text('NARRATION / TERMS', MARGIN, leftSummaryY, { width: summaryLeftW });
        doc.fillColor(SLATE).font('Helvetica').fontSize(8).text(invoice.narration, MARGIN, doc.y + 2, { width: summaryLeftW });
        leftSummaryY = doc.y + 8;
      }

      if (primaryBank?.accountNumber) {
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7.8).text('COMPANY BANK DETAILS', MARGIN, leftSummaryY, { width: summaryLeftW });
        const bankLines = [
          primaryBank.bankName ? `Bank: ${primaryBank.bankName}${primaryBank.branchName ? ` (${primaryBank.branchName})` : ''}` : '',
          `A/c No.: ${primaryBank.accountNumber}${primaryBank.ifscCode ? `   |   IFSC: ${primaryBank.ifscCode}` : ''}`,
          primaryBank.accountHolderName ? `A/c Name: ${primaryBank.accountHolderName}` : '',
        ].filter(Boolean);
        doc.fillColor(SLATE).font('Helvetica').fontSize(7.8).text(bankLines.join('\n'), MARGIN, doc.y + 2, { width: summaryLeftW });
        leftSummaryY = doc.y + 8;
      }

      // Totals Table on Right
      const totalRows = [
        ['Subtotal (Gross)', formatMoney(invoice.subtotal, moneyLabel)],
      ];
      if (Number(invoice.discountTotal || 0) > 0) {
        totalRows.push(['Discount (-)', formatMoney(-Number(invoice.discountTotal), moneyLabel)]);
      }
      totalRows.push(['Taxable Value', formatMoney(invoice.taxableTotal, moneyLabel)]);

      if (isInterstate) {
        totalRows.push(['Output IGST', formatMoney(invoice.igstTotal, moneyLabel)]);
      } else {
        totalRows.push(['Output CGST', formatMoney(invoice.cgstTotal, moneyLabel)]);
        totalRows.push(['Output SGST', formatMoney(invoice.sgstTotal, moneyLabel)]);
      }
      if (Number(invoice.otherCharges || 0) > 0) {
        const ocLabel = invoice.otherChargesDescription ? `Other Charges (${invoice.otherChargesDescription})` : 'Other Charges';
        totalRows.push([ocLabel, formatMoney(invoice.otherCharges, moneyLabel)]);
      }
      if (Math.abs(Number(invoice.roundOff || 0)) >= 0.01) {
        totalRows.push(['Round Off', formatMoney(invoice.roundOff, moneyLabel)]);
      }

      let ry = summaryStartY;
      for (const [label, val] of totalRows) {
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.3).text(label, summaryRightX + 8, ry + 3, { width: summaryRightW * 0.56 });
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.3).text(val, summaryRightX + summaryRightW * 0.56, ry + 3, {
          width: summaryRightW * 0.44 - 8,
          align: 'right',
        });
        ry += 15;
      }

      doc.rect(summaryRightX, ry + 2, summaryRightW, 24).fill(NAVY);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5).text('GRAND TOTAL', summaryRightX + 8, ry + 9, { width: summaryRightW * 0.48 });
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text(
        formatMoney(invoice.totalAmount, moneyLabel),
        summaryRightX + summaryRightW * 0.48,
        ry + 9,
        { width: summaryRightW * 0.52 - 8, align: 'right' }
      );
      ry += 28;

      const summaryEndY = Math.max(leftSummaryY, ry);
      doc.roundedRect(summaryRightX, summaryStartY, summaryRightW, ry - summaryStartY, 4).strokeColor(BORDER).lineWidth(0.75).stroke();

      y = summaryEndY + 18;
      if (y + 65 > BOTTOM_LIMIT) {
        doc.addPage();
        y = MARGIN;
      }

      // Settlement Snapshot + Authorized Signatory Footer
      doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_W, y).strokeColor(BORDER).lineWidth(0.7).stroke();
      y += 10;

      doc.fillColor(MUTED).font('Helvetica').fontSize(7.6).text(
        'Declaration: Certified that the particulars given above are true and correct and the amount indicated represents the price actually charged.',
        MARGIN,
        y,
        { width: CONTENT_W * 0.58 }
      );
      if (invoice.status === 'posted') {
        doc.fillColor(SLATE).font('Helvetica-Bold').fontSize(7.6).text(
          `Paid: ${formatMoney(invoice.settledAmount || 0, moneyLabel)}   |   Balance Due: ${formatMoney(invoice.balanceDue ?? invoice.totalAmount, moneyLabel)}`,
          MARGIN,
          doc.y + 4,
          { width: CONTENT_W * 0.58 }
        );
      }

      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.5).text(`For ${sellerName}`, MARGIN + CONTENT_W * 0.62, y, {
        width: CONTENT_W * 0.38,
        align: 'right',
      });
      doc.fillColor(MUTED).font('Helvetica').fontSize(7.8).text('Authorized Signatory', MARGIN + CONTENT_W * 0.62, y + 36, {
        width: CONTENT_W * 0.38,
        align: 'right',
      });

      // Stamp Page Numbers across all buffered pages
      const pageRange = doc.bufferedPageRange();
      for (let i = 0; i < pageRange.count; i++) {
        doc.switchToPage(i);
        doc.fillColor(MUTED).font('Helvetica').fontSize(7.5).text(
          `Computer Generated Document — ${invoice.invoiceNumber}   |   Page ${i + 1} of ${pageRange.count}`,
          MARGIN,
          PAGE_H - 30,
          { width: CONTENT_W, align: 'center' }
        );
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
