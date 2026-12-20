/**
 * Standard Indian Handicraft/Boutique GST calculation helpers.
 * Rule: Base price > ₹2,500 => 18% GST, otherwise (<= ₹2,500) => 5% GST.
 * Total product selling price = Base Price + GST Amount (GST included in catalog price).
 */

function computeGstFromBasePrice(rawBasePrice) {
  const base = Math.max(0, Number(rawBasePrice) || 0);
  if (!base) {
    return { basePrice: 0, gstRate: 5, gstAmount: 0, totalPrice: 0 };
  }
  const gstRate = base > 2500 ? 18 : 5;
  const gstAmount = Math.round((base * gstRate) / 100);
  const totalPrice = Math.round(base + gstAmount);
  return {
    basePrice: Math.round(base * 100) / 100,
    gstRate,
    gstAmount,
    totalPrice
  };
}

function extractIncludedGstFromTotalPrice(rawTotalPrice, explicitBasePrice, explicitGstRate, explicitGstAmount) {
  const total = Math.max(0, Number(rawTotalPrice) || 0);
  if (!total) {
    return { basePrice: 0, gstRate: 5, gstAmount: 0, totalPrice: 0 };
  }

  if (Number(explicitBasePrice) > 0) {
    const cleanBase = Number(explicitBasePrice);
    const rate = Number(explicitGstRate) || (cleanBase > 2500 ? 18 : 5);
    const gstAmt =
      explicitGstAmount !== undefined && Number(explicitGstAmount) >= 0
        ? Math.round(Number(explicitGstAmount))
        : Math.max(0, Math.round(total - cleanBase));
    return {
      basePrice: cleanBase,
      gstRate: rate,
      gstAmount: gstAmt,
      totalPrice: total
    };
  }

  const rate = total > Math.round(2500 * 1.05) ? 18 : 5;
  const basePrice = Math.round(total / (1 + rate / 100));
  const gstAmount = Math.max(0, Math.round(total - basePrice));
  return {
    basePrice,
    gstRate: rate,
    gstAmount,
    totalPrice: total
  };
}

module.exports = {
  computeGstFromBasePrice,
  extractIncludedGstFromTotalPrice
};
