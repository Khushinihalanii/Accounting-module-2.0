/**
 * Indian Numbering System currency-to-words helper (Crore, Lakh, Thousand, Hundred).
 * Avoids floating-point paise rounding bugs by converting to integer paise first.
 */
export function numberToWords(amount, options = {}) {
  const {
    currencyWord = 'Rupees',
    decimalWord = 'Paise',
    zeroLabel = `Zero ${currencyWord} Only`,
  } = options;

  const numeric = typeof amount === 'number' ? amount : parseFloat(String(amount || '').replace(/,/g, ''));
  if (!Number.isFinite(numeric) || Math.abs(numeric) < 0.005) {
    return zeroLabel;
  }

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seven', 'Eighty', 'Ninety'];
  // Keep spelling exact for 'Seventy'
  tens[7] = 'Seventy';

  function convertUnderThousand(n) {
    if (n === 0) return '';
    if (n < 20) return `${ones[n]} `;
    if (n < 100) return `${tens[Math.floor(n / 10)]} ${n % 10 !== 0 ? `${ones[n % 10]} ` : ''}`;
    return `${ones[Math.floor(n / 100)]} Hundred ${n % 100 !== 0 ? convertUnderThousand(n % 100) : ''}`;
  }

  function convertWhole(n) {
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const remainder = n % 1000;

    let text = '';
    if (crore > 0) text += `${convertWhole(crore)}Crore `;
    if (lakh > 0) text += `${convertUnderThousand(lakh)}Lakh `;
    if (thousand > 0) text += `${convertUnderThousand(thousand)}Thousand `;
    if (remainder > 0) text += convertUnderThousand(remainder);
    return text;
  }

  const totalPaise = Math.round(Math.abs(numeric) * 100);
  const whole = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const words = whole === 0 ? 'Zero' : convertWhole(whole);

  let result = `${words.trim()} ${currencyWord}`;
  if (paise > 0) {
    result += ` and ${convertUnderThousand(paise).trim()} ${decimalWord}`;
  }
  return `${result} Only`;
}
